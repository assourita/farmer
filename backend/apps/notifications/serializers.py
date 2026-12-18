from rest_framework import serializers

from .models import OutboundMessage


class OutboundMessageSerializer(serializers.ModelSerializer):
    class Meta:
        model = OutboundMessage
        fields = ("id", "channel", "to", "kind", "reference", "body", "status", "provider", "error", "created_at")


class SendInvoiceSerializer(serializers.Serializer):
    phone = serializers.CharField(max_length=32, required=False, allow_blank=True)
    channel = serializers.ChoiceField(choices=["WHATSAPP", "SMS"], default="WHATSAPP")
    receipt = serializers.BooleanField(default=False)


class RemindSerializer(serializers.Serializer):
    invoice_ids = serializers.ListField(child=serializers.UUIDField(), required=False)
    force = serializers.BooleanField(default=False)
