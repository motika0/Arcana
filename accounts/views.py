from django.shortcuts import render

# Create your views here.
def acc(request):
    return render(request, 'accounts/user-cabinet.html')

def online_call(request):
    return render(request, "consultations/online-call.html")

