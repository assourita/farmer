from rest_framework import generics, status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.common.api import FarmQuerysetMixin, get_request_farm
from apps.permissions.rbac import HasFarmPermission

from .models import SpendingRequest
from .serializers import SpendingRequestSerializer
from .services import approve_spending, cancel_spending, reject_spending


class SpendingListView(FarmQuerysetMixin, generics.ListAPIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    required_any_permissions = ("finance.view", "treasury.manage")
    serializer_class = SpendingRequestSerializer
    queryset = SpendingRequest.objects.select_related(
        "cash_account", "employee", "requested_by", "decided_by"
    )
    filterset_fields = ("status", "kind")


class _DecisionView(APIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    required_permissions = ("finance.approve",)

    def decide(self, request, farm, id):
        raise NotImplementedError

    def post(self, request, id):
        try:
            row = self.decide(request, get_request_farm(request), id)
        except SpendingRequest.DoesNotExist:
            return Response(status=status.HTTP_404_NOT_FOUND)
        except PermissionError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_403_FORBIDDEN)
        except ValueError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        return Response(SpendingRequestSerializer(row).data)


class ApproveSpendingView(_DecisionView):
    def decide(self, request, farm, id):
        return approve_spending(request_id=id, farm=farm, user=request.user)


class RejectSpendingView(_DecisionView):
    def decide(self, request, farm, id):
        return reject_spending(
            request_id=id,
            farm=farm,
            user=request.user,
            note=str(request.data.get("note") or request.data.get("reason") or ""),
        )


class CancelSpendingView(_DecisionView):
    required_permissions = ("treasury.manage",)

    def decide(self, request, farm, id):
        return cancel_spending(request_id=id, farm=farm, user=request.user)
