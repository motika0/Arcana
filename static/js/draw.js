import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

const root = document.querySelector("[data-draw]");

if (root) {
    start(root).catch((error) => {
        console.error(error);
        root.classList.add("is-fallback");
    });
}

async function start(root) {
    const config = JSON.parse(document.getElementById("draw-config").textContent);

    const stageEl = root.querySelector("[data-draw-stage]");
    const hintEl = root.querySelector("[data-draw-hint]");
    const counterEl = root.querySelector("[data-draw-counter]");
    const startButton = root.querySelector("[data-draw-start]");
    const captionsEl = root.querySelector("[data-draw-captions]");
    const resultLink = root.querySelector("[data-draw-result]");
    const skipLink = root.querySelector("[data-draw-skip]");
    const csrf = root.querySelector("input[name=csrfmiddlewaretoken]")?.value || "";

    // ---------- Настройки ----------
    const PICK = config.count;           // сколько карт выбирать (1, 3 или 4)
    const TOTAL = config.total;          // 78
    const CARD_W = 0.7;                  // пропорция карты 7:12
    const CARD_H = 1.2;
    const CARD_T = 0.012;
    const RADIUS = 2.7;                  // радиус шара
    const IDLE_SPIN = 0.25;              // скорость вращения шара, рад/с
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const clamp = THREE.MathUtils.clamp;
    const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
    const wait = (ms) => tween(ms, () => {});

    // ---------- Рендер ----------
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.domElement.className = "draw__canvas";
    stageEl.prepend(renderer.domElement);
    const canvas = renderer.domElement;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 100);
    scene.add(camera);

    scene.add(new THREE.AmbientLight(0xffffff, 1.1));

    const keyLight = new THREE.DirectionalLight(0xfff1d0, 2.4);
    keyLight.position.set(3, 5, 8);
    scene.add(keyLight);

    const rimLight = new THREE.PointLight(0xb89955, 40, 30);
    rimLight.position.set(-6, 2, -4);
    scene.add(rimLight);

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

    // ---------- Текстуры ----------
    const textureLoader = new THREE.TextureLoader();

    const loadTexture = (url) =>
        new Promise((resolve, reject) => {
            textureLoader.load(
                url,
                (texture) => {
                    texture.colorSpace = THREE.SRGBColorSpace;
                    texture.anisotropy = renderer.capabilities.getMaxAnisotropy();
                    resolve(texture);
                },
                undefined,
                reject
            );
        });

    function canvasTexture(draw) {
        const el = document.createElement("canvas");
        el.width = 350;
        el.height = 600;
        draw(el.getContext("2d"));
        const texture = new THREE.CanvasTexture(el);
        texture.colorSpace = THREE.SRGBColorSpace;
        return texture;
    }

    // Рубашка по умолчанию, если card-back.jpg ещё нет
    const makeFallbackBack = () =>
        canvasTexture((g) => {
            g.fillStyle = "#14324b";
            g.fillRect(0, 0, 350, 600);
            g.strokeStyle = "#b89955";
            g.lineWidth = 6;
            g.strokeRect(14, 14, 322, 572);
            g.lineWidth = 2;
            g.strokeRect(28, 28, 294, 544);
            g.fillStyle = "#b89955";
            g.font = "120px serif";
            g.textAlign = "center";
            g.textBaseline = "middle";
            g.fillText("✦", 175, 300);
        });

    // Лицо по умолчанию, если картинки карты нет
    const makeNameTexture = (name) =>
        canvasTexture((g) => {
            g.fillStyle = "#e8ddbf";
            g.fillRect(0, 0, 350, 600);
            g.strokeStyle = "#b89955";
            g.lineWidth = 6;
            g.strokeRect(14, 14, 322, 572);
            g.fillStyle = "#0d2d43";
            g.font = "34px serif";
            g.textAlign = "center";
            g.textBaseline = "middle";
            name.split(" ").forEach((word, i, words) => {
                g.fillText(word, 175, 300 + (i - (words.length - 1) / 2) * 44);
            });
        });

    let backTexture;

    try {
        backTexture = config.backImage
            ? await loadTexture(config.backImage)
            : makeFallbackBack();
    } catch (error) {
        backTexture = makeFallbackBack();
    }

    const sideMaterial = new THREE.MeshStandardMaterial({
        color: 0xb89955,
        roughness: 0.5,
        metalness: 0.4,
    });
    const backMaterial = new THREE.MeshStandardMaterial({
        map: backTexture,
        roughness: 0.55,
    });

    // ---------- Геометрия карты (card.glb или простая коробка) ----------
    async function loadCardGeometry() {
        if (config.cardModel) {
            try {
                const gltf = await new GLTFLoader().loadAsync(config.cardModel);
                const parts = [];

                gltf.scene.updateMatrixWorld(true);
                gltf.scene.traverse((object) => {
                    if (!object.isMesh) return;
                    const geometry = object.geometry.clone();
                    geometry.applyMatrix4(object.matrixWorld);
                    parts.push(geometry);
                });

                // Ожидаем 3 материала: бока, рубашка, лицо — именно в этом порядке
                if (parts.length === 3) {
                    const merged = mergeGeometries(parts, true);

                    if (merged) {
                        merged.center();
                        merged.computeBoundingBox();
                        const size = merged.boundingBox.getSize(new THREE.Vector3());
                        const k = CARD_H / size.y;
                        merged.scale(k, k, k);
                        return { geometry: merged, kind: "glb" };
                    }
                }

                console.warn("card.glb: нужно ровно 3 материала (бока, рубашка, лицо).");
            } catch (error) {
                console.warn("card.glb не загружен, используется простая карта.", error);
            }
        }

        return { geometry: new THREE.BoxGeometry(CARD_W, CARD_H, CARD_T), kind: "box" };
    }

    const { geometry, kind } = await loadCardGeometry();

    // Рубашка смотрит в +Z, лицо — в −Z
    const materialsFor = (faceMaterial) =>
        kind === "glb"
            ? [sideMaterial, backMaterial, faceMaterial]
            : [sideMaterial, sideMaterial, sideMaterial, sideMaterial, backMaterial, faceMaterial];

    // ---------- Колода и шар (78 карт одним вызовом отрисовки) ----------
    const sphereGroup = new THREE.Group();
    sphereGroup.rotation.x = -0.5;
    scene.add(sphereGroup);

    const inst = new THREE.InstancedMesh(geometry, materialsFor(backMaterial), TOTAL);
    inst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    inst.frustumCulled = false;
    inst.setColorAt(0, new THREE.Color(1, 1, 1));
    sphereGroup.add(inst);

    const dummy = new THREE.Object3D();
    const tmpP = new THREE.Vector3();
    const tmpQ = new THREE.Quaternion();
    const tmpV = new THREE.Vector3();
    const tmpM = new THREE.Matrix4();

    function setPose(i, position, quaternion, scale) {
        dummy.position.copy(position);
        dummy.quaternion.copy(quaternion);
        dummy.scale.setScalar(scale);
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
    }

    const deckPos = [];
    const deckQuat = [];
    const spherePos = [];
    const sphereQuat = [];
    const lift = [];
    const drift = [];
    const golden = Math.PI * (3 - Math.sqrt(5));

    for (let i = 0; i < TOTAL; i++) {
        // Колода: стопка, рубашка к камере
        deckPos.push(
            new THREE.Vector3(
                (Math.random() - 0.5) * 0.04,
                (Math.random() - 0.5) * 0.04,
                (i - TOTAL / 2) * 0.014
            )
        );
        deckQuat.push(
            new THREE.Quaternion().setFromEuler(
                new THREE.Euler(0, 0, (Math.random() - 0.5) * 0.08)
            )
        );

        // Шар: точки по спирали Фибоначчи, рубашка смотрит наружу
        const y = 1 - (i / (TOTAL - 1)) * 2;
        const r = Math.sqrt(1 - y * y);
        const theta = golden * i;
        const p = new THREE.Vector3(Math.cos(theta) * r, y, Math.sin(theta) * r)
            .multiplyScalar(RADIUS);

        spherePos.push(p);

        dummy.position.copy(p);
        dummy.scale.setScalar(1);
        dummy.lookAt(p.clone().multiplyScalar(2));
        sphereQuat.push(dummy.quaternion.clone());

        lift.push(0.6 + Math.random() * 1.6);
        drift.push(
            new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5)
                .multiplyScalar(2.5)
        );

        setPose(i, deckPos[i], deckQuat[i], 1);
    }

    inst.instanceMatrix.needsUpdate = true;

    // ---------- Лоток для выбранных карт (привязан к камере) ----------
    let mode = "tray"; // tray — внизу сцены, table — крупно по центру
    const slotsRoot = new THREE.Group();
    camera.add(slotsRoot);

    const slots = Array.from({ length: PICK }, () => {
        const slot = new THREE.Object3D();
        slotsRoot.add(slot);
        return slot;
    });

    function computeLayout() {
        const d = mode === "tray" ? 5 : 7;
        const halfH = d * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
        const availW = 2 * halfH * camera.aspect * 0.92;
        const gap = mode === "tray" ? 0.3 : 0.25;
        const byWidth = availW / (PICK * CARD_W + (PICK - 1) * gap);
        const scale =
            mode === "tray"
                ? Math.min(0.5, byWidth)
                : Math.min(2.0, byWidth, (halfH * 2 * 0.62) / CARD_H);
        const step = (CARD_W + gap) * scale;

        return slots.map((_, k) => ({
            pos: new THREE.Vector3(
                (k - (PICK - 1) / 2) * step,
                mode === "tray" ? -halfH * 0.68 : halfH * 0.05,
                -d
            ),
            scale,
        }));
    }

    function applyLayout() {
        computeLayout().forEach((target, k) => {
            slots[k].position.copy(target.pos);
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
                slot.position.lerpVectors(from[k].p, to[k].pos, e);
                slot.scale.setScalar(THREE.MathUtils.lerp(from[k].s, to[k].scale, e));
            });
        });
    }

    function resize() {
        const w = Math.max(1, stageEl.clientWidth);
        const h = Math.max(1, stageEl.clientHeight);

        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        camera.position.set(0, 0, Math.max(10, 9.6 / camera.aspect));
        camera.updateProjectionMatrix();
        applyLayout();
    }

    new ResizeObserver(resize).observe(stageEl);
    resize();

    // ---------- Подсказки ----------
    const word = PICK === 1 ? "карту" : "карты";
    const setHint = (text) => (hintEl.textContent = text);
    const setCounter = () => {
        counterEl.hidden = false;
        counterEl.textContent = `Выбрано ${picked.size} из ${PICK}`;
    };

    // ---------- Состояние ----------
    let stage = "deck"; // deck → burst → pick → gather → reveal → done
    const picked = new Set();
    const cardMeshes = [];
    const flights = [];
    let hovered = -1;
    let spin = IDLE_SPIN;
    let lastDt = 0.016;

    // ---------- Колода → шар ----------
    async function openDeck() {
        if (stage !== "deck") return;

        stage = "burst";
        startButton.hidden = true;
        setHint("Карты раскрываются…");

        const STAGGER = 14;
        const DURATION = 1600;
        const total = DURATION + TOTAL * STAGGER;

        await tween(total, (u) => {
            const elapsed = u * total;

            for (let i = 0; i < TOTAL; i++) {
                const t = ease(clamp((elapsed - i * STAGGER) / DURATION, 0, 1));
                const arc = Math.sin(Math.PI * t);

                tmpP.lerpVectors(deckPos[i], spherePos[i], t);
                tmpP.addScaledVector(drift[i], arc * 0.5);
                tmpP.y += arc * lift[i];
                tmpQ.slerpQuaternions(deckQuat[i], sphereQuat[i], t);
                setPose(i, tmpP, tmpQ, 1);
            }

            inst.instanceMatrix.needsUpdate = true;
        });

        inst.computeBoundingSphere();
        stage = "pick";
        setHint(`Выберите ${PICK} ${word}`);
        setCounter();
    }

    startButton.hidden = false;
    setHint("Потяните колоду или нажмите на неё");
    startButton.addEventListener("click", openDeck);

    // ---------- Наведение и выбор ----------
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    const tint = new THREE.Color(1.7, 1.45, 1.0);
    const plain = new THREE.Color(1, 1, 1);

    function setInstanceState(i, isHover) {
        tmpV.copy(spherePos[i]).normalize();
        tmpP.copy(spherePos[i]).addScaledVector(tmpV, isHover ? 0.22 : 0);
        setPose(i, tmpP, sphereQuat[i], 1);
        inst.setColorAt(i, isHover ? tint : plain);
        inst.instanceMatrix.needsUpdate = true;
        inst.instanceColor.needsUpdate = true;
    }

    function setHover(id) {
        if (id === hovered) return;

        if (hovered >= 0 && !picked.has(hovered)) setInstanceState(hovered, false);

        hovered = id;

        if (id >= 0) setInstanceState(id, true);

        canvas.style.cursor = id >= 0 ? "pointer" : "";
    }

    function pickAt(event) {
        const rect = canvas.getBoundingClientRect();

        pointer.set(
            ((event.clientX - rect.left) / rect.width) * 2 - 1,
            -((event.clientY - rect.top) / rect.height) * 2 + 1
        );
        raycaster.setFromCamera(pointer, camera);
        sphereGroup.updateMatrixWorld(true);

        const hit = raycaster
            .intersectObject(inst)
            .find((item) => !picked.has(item.instanceId));

        return hit ? hit.instanceId : -1;
    }

    function makeCardMesh() {
        const face = new THREE.MeshStandardMaterial({ color: 0x1c365d, roughness: 0.55 });
        const mesh = new THREE.Mesh(geometry, materialsFor(face));
        mesh.userData.face = face;
        return mesh;
    }

    function choose(id) {
        if (picked.size >= PICK || picked.has(id)) return;

        const order = picked.size;

        // Положение карты в мире — до того, как уберём её из шара
        sphereGroup.updateMatrixWorld(true);
        inst.getMatrixAt(id, tmpM);
        tmpM.premultiply(sphereGroup.matrixWorld);

        const fromP = new THREE.Vector3();
        const fromQ = new THREE.Quaternion();
        const fromS = new THREE.Vector3();
        tmpM.decompose(fromP, fromQ, fromS);

        picked.add(id);
        setHover(-1);
        setPose(id, spherePos[id], sphereQuat[id], 0.0001);
        inst.instanceMatrix.needsUpdate = true;
        setCounter();

        const mesh = makeCardMesh();
        mesh.position.copy(fromP);
        mesh.quaternion.copy(fromQ);
        mesh.scale.copy(fromS);
        scene.add(mesh);
        cardMeshes[order] = mesh;

        const slot = slots[order];
        const worldPos = new THREE.Vector3();
        const worldQuat = new THREE.Quaternion();
        const worldScale = new THREE.Vector3();

        const flight = tween(850, (u) => {
            const e = ease(u);

            slot.getWorldPosition(worldPos);
            slot.getWorldQuaternion(worldQuat);
            slot.getWorldScale(worldScale);

            mesh.position.lerpVectors(fromP, worldPos, e);
            mesh.quaternion.slerpQuaternions(fromQ, worldQuat, e);
            mesh.scale.lerpVectors(fromS, worldScale, e);
        }).then(() => {
            // После перелёта карта становится «дочерней» к слоту
            slot.add(mesh);
            mesh.position.set(0, 0, 0);
            mesh.quaternion.identity();
            mesh.scale.set(1, 1, 1);
        });

        flights.push(flight);

        if (picked.size === PICK) {
            Promise.all(flights).then(gather);
        }
    }

    // ---------- Все карты выбраны → раскрытие ----------
    async function gather() {
        stage = "gather";
        counterEl.hidden = true;
        setHint("Карты выбраны");

        await tween(900, (u) => {
            const e = ease(u);

            sphereGroup.scale.setScalar(1 - e * 0.999);
            sphereGroup.rotation.y += 0.05;
        });

        sphereGroup.visible = false;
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

    // Обычная карта переворачивается вокруг оси Y, перевёрнутая — вокруг оси X
    function flip(mesh, reversed) {
        const axis = reversed ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
        const target = new THREE.Quaternion().setFromAxisAngle(axis, Math.PI);
        const identity = new THREE.Quaternion();

        return tween(1100, (u) => {
            const e = ease(u);

            mesh.quaternion.slerpQuaternions(identity, target, e);
            mesh.position.z = Math.sin(Math.PI * e) * 0.6;
        });
    }

    function renderCaptions(cards) {
        captionsEl.replaceChildren();

        cards.forEach((card) => {
            const item = document.createElement("li");
            const name = document.createElement("strong");

            name.textContent = card.name + (card.reversed ? " (перевёрнутая)" : "");
            item.append(name, document.createTextNode(card.position));
            captionsEl.append(item);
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

        let cards;

        try {
            cards = await fetchCards();
        } catch (error) {
            setHint("Не удалось открыть карты.");
            showResult();
            return;
        }

        const textures = await Promise.all(
            cards.map((card) => loadTexture(card.image).catch(() => null))
        );

        for (let k = 0; k < cards.length; k++) {
            const mesh = cardMeshes[k];
            const face = mesh.userData.face;

            face.map = textures[k] || makeNameTexture(cards[k].name);
            face.color.set(0xffffff);
            face.needsUpdate = true;

            await flip(mesh, cards[k].reversed);
            await wait(250);
        }

        stage = "done";
        setHint("Карты открыты");
        renderCaptions(cards);
        showResult();
    }

    // ---------- Указатель: вращение шара, выбор карты, «потянуть колоду» ----------
    let down = null;

    canvas.addEventListener("pointerdown", (event) => {
        down = {
            x: event.clientX,
            y: event.clientY,
            lastX: event.clientX,
            lastY: event.clientY,
            moved: 0,
            time: performance.now(),
        };
        canvas.setPointerCapture(event.pointerId);
    });

    canvas.addEventListener("pointermove", (event) => {
        if (down) {
            const dx = event.clientX - down.lastX;
            const dy = event.clientY - down.lastY;

            down.lastX = event.clientX;
            down.lastY = event.clientY;
            down.moved += Math.abs(dx) + Math.abs(dy);

            if (stage === "pick" && down.moved > 6) {
                sphereGroup.rotation.y += dx * 0.006;
                sphereGroup.rotation.x = clamp(sphereGroup.rotation.x + dy * 0.004, -0.9, 0.9);
                spin = clamp((dx * 0.006) / Math.max(lastDt, 0.001), -3, 3);
            }

            if (stage === "deck" && down.moved > 30) {
                down = null;
                openDeck();
            }

            return;
        }

        if (stage === "pick" && event.pointerType === "mouse") {
            setHover(pickAt(event));
        }
    });

    canvas.addEventListener("pointerup", (event) => {
        if (!down) return;

        const isClick = down.moved <= 6 && performance.now() - down.time < 600;
        down = null;

        if (!isClick) return;

        if (stage === "deck") {
            openDeck();
        } else if (stage === "pick") {
            const id = pickAt(event);

            if (id >= 0) choose(id);
        }
    });

    canvas.addEventListener("pointercancel", () => {
        down = null;
    });

    canvas.addEventListener("pointerleave", () => {
        if (!down) setHover(-1);
    });

    // ---------- Главный цикл ----------
    const clock = new THREE.Clock();

    renderer.setAnimationLoop(() => {
        const dt = Math.min(clock.getDelta(), 0.05);
        lastDt = dt;

        const now = performance.now();

        for (const task of [...tasks]) {
            if (task(now)) tasks.delete(task);
        }

        if (stage === "burst" || stage === "pick") {
            sphereGroup.rotation.y += spin * dt;
            spin += (IDLE_SPIN - spin) * Math.min(1, dt * 1.5);
        }

        renderer.render(scene, camera);
    });
}