import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

const root = document.querySelector("[data-draw]");

if (root) {
    start(root).catch((error) => {
        console.error("Интерактивное гадание не запустилось:", error);
        root.classList.add("is-fallback");
    });
}

async function start(root) {
    const config = JSON.parse(document.getElementById("draw-config").textContent);

    if (!config.model) {
        throw new Error("Не найден файл static/models/card_sphere.glb");
    }

    const stageEl = root.querySelector("[data-draw-stage]");
    const hintEl = root.querySelector("[data-draw-hint]");
    const counterEl = root.querySelector("[data-draw-counter]");
    const startButton = root.querySelector("[data-draw-start]");
    const captionsEl = root.querySelector("[data-draw-captions]");
    const resultLink = root.querySelector("[data-draw-result]");
    const skipLink = root.querySelector("[data-draw-skip]");
    const csrf = root.querySelector("input[name=csrfmiddlewaretoken]")?.value || "";

    // ---------- Настройки ----------
    const PICK = config.count;        // сколько карт выбирать (1, 3 или 4)
    const FOV = 68;                   // угол обзора камеры внутри шара
    const SPIN_SPEED = 0.14;          // скорость вращения шара, рад/с
    const HOVER_LIFT = 0.09;          // насколько карта приближается при наведении
    const LOOK_SPEED = 0.0045;        // чувствительность «осмотра» мышью/пальцем
    const MAX_PITCH = 1.25;           // ограничение взгляда вверх/вниз
    const LAMP_POWER = 36;            // яркость лампы в центре шара
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const clamp = THREE.MathUtils.clamp;
    const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

    const setHint = (text) => (hintEl.textContent = text);

    // ---------- Сцена: камера в центре шара ----------
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.domElement.className = "draw__canvas";
    stageEl.prepend(renderer.domElement);
    const canvas = renderer.domElement;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(FOV, 1, 0.05, 100);
    camera.rotation.order = "YXZ";
    scene.add(camera);

    scene.add(new THREE.AmbientLight(0xffffff, 1.2));
    const lamp = new THREE.PointLight(0xfff0d0, LAMP_POWER, 0, 2);   // в центре, рядом с камерой
    scene.add(lamp);

    // ---------- Анимации ----------
    const tasks = new Set();

    function tween(duration, update) {
        return new Promise((resolve) => {
            const length = reduceMotion ? 1 : duration;
            const begin = performance.now();

            tasks.add((now) => {
                const t = Math.min(1, (now - begin) / length);
                update(t);

                if (t >= 1) {
                    resolve();
                    return true;
                }

                return false;
            });
        });
    }

    const wait = (ms) => tween(ms, () => {});

    // ---------- Текстуры (для лиц карт, приходят с сервера) ----------
    // flipY = false: так устроены UV, экспортированные из Blender в glTF
    const textureLoader = new THREE.TextureLoader();

    const loadTexture = (url) =>
        new Promise((resolve, reject) => {
            textureLoader.load(
                url,
                (texture) => {
                    texture.flipY = false;
                    texture.colorSpace = THREE.SRGBColorSpace;
                    texture.anisotropy = renderer.capabilities.getMaxAnisotropy();
                    resolve(texture);
                },
                undefined,
                reject
            );
        });

    function nameTexture(name) {
        const el = document.createElement("canvas");
        el.width = 400;
        el.height = 700;
        const g = el.getContext("2d");

        g.fillStyle = "#e8ddbf";
        g.fillRect(0, 0, 400, 700);
        g.strokeStyle = "#b89955";
        g.lineWidth = 6;
        g.strokeRect(14, 14, 372, 672);
        g.fillStyle = "#0d2d43";
        g.font = "40px serif";
        g.textAlign = "center";
        g.textBaseline = "middle";

        name.split(" ").forEach((word, i, words) => {
            g.fillText(word, 200, 350 + (i - (words.length - 1) / 2) * 50);
        });

        const texture = new THREE.CanvasTexture(el);
        texture.flipY = false;
        texture.colorSpace = THREE.SRGBColorSpace;
        return texture;
    }

    // ---------- Модель из Blender ----------
    setHint("Загружаем модель…");

    const gltf = await new GLTFLoader().loadAsync(config.model, (event) => {
        if (event.lengthComputable) {
            setHint(`Загружаем модель… ${Math.round((event.loaded / event.total) * 100)}%`);
        }
    });

    const world = gltf.scene;
    scene.add(world);

    const sphereRoot = world.getObjectByName("Sphere_Root") || world;

    const cards = [];

    world.traverse((object) => {
        if (/^Card_\d+$/.test(object.name)) cards.push(object);
    });

    cards.sort((a, b) => a.name.localeCompare(b.name));

    if (cards.length < PICK) {
        throw new Error(`В модели ${cards.length} карт, нужно не меньше ${PICK}.`);
    }

    // Рубашка и лицо находятся по именам материалов Back / Face
    cards.forEach((card) => {
        card.userData.isCard = true;
        card.userData.h = 0;

        card.traverse((object) => {
            if (!object.isMesh) return;

            const materialName = object.material && object.material.name;

            if (materialName === "Back") {
                object.material = object.material.clone();   // своя копия — для подсветки
                object.material.emissive = new THREE.Color(0xb89955);
                object.material.emissiveIntensity = 0;
                card.userData.back = object;
            } else if (materialName === "Face") {
                card.userData.face = object;
            }
        });
    });

    if (!cards[0].userData.face) {
        console.warn("У карты нет материала с именем Face — лица показаться не смогут.");
    }

    // Размер карты берём из модели
    const sizeSource = cards[0].userData.back || cards[0].userData.face;
    sizeSource.geometry.computeBoundingBox();
    const cardSize = sizeSource.geometry.boundingBox.getSize(new THREE.Vector3());
    const CARD_H = cardSize.y || 1.4;
    const CARD_W = cardSize.x || 0.8;

    // Анимация раздачи из Blender (клипы всех карт объединяем в один)
    const mixer = new THREE.AnimationMixer(world);
    let dealAction = null;
    let dealFinished = false;

    if (gltf.animations.length) {
        const clip = new THREE.AnimationClip(
            "Deal",
            -1,
            gltf.animations.flatMap((item) => item.tracks)
        );

        dealAction = mixer.clipAction(clip);
        dealAction.setLoop(THREE.LoopOnce, 1);
        dealAction.clampWhenFinished = true;
        dealAction.timeScale = reduceMotion ? 100 : 1;
        mixer.addEventListener("finished", () => {
            dealFinished = true;
        });
    }

    // ---------- Лоток для выбранных карт (привязан к камере) ----------
    let mode = "tray"; // tray — внизу, table — крупно по центру
    const slotsRoot = new THREE.Group();
    camera.add(slotsRoot);

    const slots = Array.from({ length: PICK }, () => {
        const slot = new THREE.Object3D();
        slotsRoot.add(slot);
        return slot;
    });

    function computeLayout() {
        const distance = mode === "tray" ? 5 : 7;
        const halfH = distance * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
        const viewH = halfH * 2;
        const availW = viewH * camera.aspect * 0.92;
        const gap = mode === "tray" ? 0.3 : 0.25;

        const byWidth = availW / (PICK * CARD_W + (PICK - 1) * gap);
        const byHeight = ((mode === "tray" ? 0.22 : 0.58) * viewH) / CARD_H;
        const scale = Math.min(byWidth, byHeight);
        const step = (CARD_W + gap) * scale;

        return slots.map((_, k) => ({
            position: new THREE.Vector3(
                (k - (PICK - 1) / 2) * step,
                mode === "tray" ? -halfH * 0.66 : halfH * 0.03,
                -distance
            ),
            scale,
        }));
    }

    function applyLayout() {
        computeLayout().forEach((target, k) => {
            slots[k].position.copy(target.position);
            slots[k].scale.setScalar(target.scale);
        });
    }

    function moveSlots(nextMode) {
        const from = slots.map((slot) => ({ p: slot.position.clone(), s: slot.scale.x }));
        mode = nextMode;
        const to = computeLayout();

        return tween(900, (u) => {
            const e = ease(u);

            slots.forEach((slot, k) => {
                slot.position.lerpVectors(from[k].p, to[k].position, e);
                slot.scale.setScalar(THREE.MathUtils.lerp(from[k].s, to[k].scale, e));
            });
        });
    }

    function resize() {
        const w = Math.max(1, stageEl.clientWidth);
        const h = Math.max(1, stageEl.clientHeight);

        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        applyLayout();
    }

    new ResizeObserver(resize).observe(stageEl);
    resize();

    // ---------- Состояние ----------
    let stage = "deck";          // deck → dealing → pick → gather → reveal → done
    const picked = [];
    const flights = [];
    let hovered = null;
    let spinFactor = 1;

    let lookYaw = 0;
    let lookPitch = 0;
    let yawVelocity = 0;
    let pitchVelocity = 0;

    const word = PICK === 1 ? "карту" : "карты";

    function updateCounter() {
        counterEl.hidden = false;
        counterEl.textContent = `Выбрано ${picked.length} из ${PICK}`;
    }

    // ---------- Колода → шар (анимация из Blender) ----------
    function freezeSphere() {
        // Фиксируем конечную позу карт и отпускаем анимацию
        const poses = cards.map((card) => ({
            p: card.position.clone(),
            q: card.quaternion.clone(),
            s: card.scale.clone(),
        }));

        mixer.stopAllAction();

        cards.forEach((card, i) => {
            card.position.copy(poses[i].p);
            card.quaternion.copy(poses[i].q);
            card.scale.copy(poses[i].s);
            card.userData.base = card.position.clone();
            card.userData.h = 0;
        });

        stage = "pick";
        setHint(`Выберите ${PICK} ${word}`);
        updateCounter();
    }

    function openDeck() {
        if (stage !== "deck") return;

        startButton.hidden = true;

        if (!dealAction) {
            // В модели нет анимации — сразу показываем шар
            freezeSphere();
            return;
        }

        stage = "dealing";
        setHint("Карты раскрываются…");
        dealAction.reset();
        dealAction.play();
    }

    startButton.hidden = false;
    setHint("Потяните колоду или нажмите на неё");
    startButton.addEventListener("click", openDeck);

    // ---------- Наведение и выбор карт ----------
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();

    function cardOf(object) {
        let current = object;

        while (current) {
            if (current.userData && current.userData.isCard) return current;
            current = current.parent;
        }

        return null;
    }

    function cardAt(event) {
        const rect = canvas.getBoundingClientRect();

        pointer.set(
            ((event.clientX - rect.left) / rect.width) * 2 - 1,
            -((event.clientY - rect.top) / rect.height) * 2 + 1
        );
        raycaster.setFromCamera(pointer, camera);
        scene.updateMatrixWorld(true);

        const available = cards.filter((card) => !card.userData.picked);

        for (const hit of raycaster.intersectObjects(available, true)) {
            const card = cardOf(hit.object);

            if (card && !card.userData.picked) return card;
        }

        return null;
    }

    function setGlow(card, amount) {
        const back = card.userData.back;

        if (back) back.material.emissiveIntensity = amount * 0.7;
    }

    function setHover(card) {
        if (card === hovered) return;
        hovered = card;
        canvas.style.cursor = card ? "pointer" : "";
    }

    function choose(card) {
        if (picked.length >= PICK || card.userData.picked) return;

        const order = picked.length;
        picked.push(card);
        card.userData.picked = true;
        setHover(null);
        setGlow(card, 0);
        updateCounter();

        // Переносим карту под камеру, сохранив её положение в мире
        scene.updateMatrixWorld(true);
        camera.attach(card);

        const slot = slots[order];
        const fromP = card.position.clone();
        const fromQ = card.quaternion.clone();
        const fromS = card.scale.clone();

        const flight = tween(850, (u) => {
            const e = ease(u);

            card.position.lerpVectors(fromP, slot.position, e);
            card.quaternion.slerpQuaternions(fromQ, slot.quaternion, e);
            card.scale.lerpVectors(fromS, slot.scale, e);
        }).then(() => {
            slot.add(card);
            card.position.set(0, 0, 0);
            card.quaternion.identity();
            card.scale.set(1, 1, 1);
        });

        flights.push(flight);

        if (picked.length === PICK) {
            Promise.all(flights).then(gather);
        }
    }

    // ---------- Все карты выбраны → раскрытие ----------
    async function gather() {
        stage = "gather";
        counterEl.hidden = true;
        setHint("Карты выбраны");

        await tween(900, (u) => {
            sphereRoot.scale.setScalar(1 - ease(u) * 0.999);
        });

        sphereRoot.visible = false;
        await moveSlots("table");
        await reveal();
    }

    async function fetchCards() {
        const response = await fetch(config.revealUrl, {
            method: "POST",
            credentials: "same-origin",
            headers: {
                "X-CSRFToken": csrf,
                "X-Requested-With": "XMLHttpRequest",
            },
        });

        if (!response.ok) throw new Error("reveal failed");

        const data = await response.json();
        return data.cards;
    }

    // Обычная карта переворачивается вокруг вертикальной оси,
    // перевёрнутая — вокруг горизонтальной (картинка окажется вверх ногами)
    function flip(card, reversed) {
        const axis = reversed ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
        const target = new THREE.Quaternion().setFromAxisAngle(axis, Math.PI);
        const identity = new THREE.Quaternion();

        return tween(1100, (u) => {
            const e = ease(u);

            card.quaternion.slerpQuaternions(identity, target, e);
            card.position.z = Math.sin(Math.PI * e) * 0.6;
        });
    }

    function setFace(card, texture) {
        const part = card.userData.face;

        if (!part) return;

        const material = part.material.clone();
        material.map = texture;
        material.color.set(0xffffff);
        material.needsUpdate = true;
        part.material = material;
    }

    function renderCaptions(items) {
        captionsEl.replaceChildren();

        items.forEach((item) => {
            const li = document.createElement("li");
            const title = document.createElement("strong");

            title.textContent = item.name + (item.reversed ? " (перевёрнутая)" : "");
            li.append(title, document.createTextNode(item.position));
            captionsEl.append(li);
        });

        captionsEl.hidden = false;
    }

    function showResult() {
        resultLink.hidden = false;
        skipLink.hidden = true;
    }

    async function reveal() {
        stage = "reveal";
        setHint("Открываем карты…");

        let items;

        try {
            items = await fetchCards();
        } catch (error) {
            setHint("Не удалось открыть карты.");
            showResult();
            return;
        }

        const textures = await Promise.all(
            items.map((item) => loadTexture(item.image).catch(() => null))
        );

        for (let k = 0; k < items.length; k++) {
            const card = picked[k];

            setFace(card, textures[k] || nameTexture(items[k].name));

            await flip(card, items[k].reversed);
            await wait(250);
        }

        stage = "done";
        setHint("Карты открыты");
        renderCaptions(items);
        showResult();
    }

    // ---------- Указатель: осмотр изнутри, выбор карты, «потянуть колоду» ----------
    let drag = null;

    canvas.addEventListener("pointerdown", (event) => {
        drag = {
            lastX: event.clientX,
            lastY: event.clientY,
            moved: 0,
            time: performance.now(),
        };
        canvas.setPointerCapture(event.pointerId);
    });

    canvas.addEventListener("pointermove", (event) => {
        if (drag) {
            const dx = event.clientX - drag.lastX;
            const dy = event.clientY - drag.lastY;

            drag.lastX = event.clientX;
            drag.lastY = event.clientY;
            drag.moved += Math.abs(dx) + Math.abs(dy);

            if (stage === "deck" && drag.moved > 30) {
                drag = null;
                openDeck();
                return;
            }

            if (stage === "pick" && drag.moved > 6) {
                lookYaw += dx * LOOK_SPEED;
                lookPitch = clamp(lookPitch + dy * LOOK_SPEED, -MAX_PITCH, MAX_PITCH);
                yawVelocity = (dx * LOOK_SPEED) / 0.016;
                pitchVelocity = (dy * LOOK_SPEED) / 0.016;
                setHover(null);
            }

            return;
        }

        if (stage === "pick" && event.pointerType === "mouse") {
            setHover(cardAt(event));
        }
    });

    canvas.addEventListener("pointerup", (event) => {
        if (!drag) return;

        const isClick = drag.moved <= 6 && performance.now() - drag.time < 600;
        drag = null;

        if (!isClick) return;

        if (stage === "deck") {
            openDeck();
        } else if (stage === "pick") {
            const card = cardAt(event);

            if (card) choose(card);
        }
    });

    canvas.addEventListener("pointercancel", () => {
        drag = null;
    });

    canvas.addEventListener("pointerleave", () => {
        if (!drag) setHover(null);
    });

    // ---------- Главный цикл ----------
    const clock = new THREE.Clock();

    renderer.setAnimationLoop(() => {
        const dt = Math.min(clock.getDelta(), 0.05);
        const now = performance.now();

        for (const task of [...tasks]) {
            if (task(now)) tasks.delete(task);
        }

        // Раздача из Blender
        if (stage === "dealing") {
            mixer.update(dt);

            if (dealFinished) {
                dealFinished = false;
                freezeSphere();
            }
        }

        // Шар вращается; при наведении на карту замедляется, чтобы её было легче выбрать
        if (stage === "pick") {
            const target = hovered ? 0.2 : 1;

            spinFactor += (target - spinFactor) * Math.min(1, dt * 6);
            sphereRoot.rotation.y += SPIN_SPEED * spinFactor * dt;

            for (const card of cards) {
                if (card.userData.picked || !card.userData.base) continue;

                const goal = card === hovered ? 1 : 0;
                const h = card.userData.h;

                if (h === goal) continue;

                const next = Math.abs(goal - h) < 0.01 ? goal : h + (goal - h) * Math.min(1, dt * 10);

                card.userData.h = next;
                card.position.copy(card.userData.base).multiplyScalar(1 - HOVER_LIFT * next);
                setGlow(card, next);
            }
        }

        // Инерция осмотра
        if (!drag) {
            lookYaw += yawVelocity * dt;
            lookPitch = clamp(lookPitch + pitchVelocity * dt, -MAX_PITCH, MAX_PITCH);
            const damping = Math.pow(0.04, dt);

            yawVelocity *= damping;
            pitchVelocity *= damping;
        }

        camera.rotation.set(lookPitch, lookYaw, 0);

        renderer.render(scene, camera);
    });
}