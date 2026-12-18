from django.urls import path

from .views import ReceiptReadView, VoiceCommandView

urlpatterns = [
    path("receipt/", ReceiptReadView.as_view(), name="assist-receipt"),
    path("voice/", VoiceCommandView.as_view(), name="assist-voice"),
]
