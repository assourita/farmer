from django.urls import path

from .views import (
    AttendanceListCreateView,
    EmployeeDetailView,
    EmployeeListCreateView,
    PayrollListCreateView,
)

urlpatterns = [
    path("", EmployeeListCreateView.as_view(), name="employees-list"),
    path("attendance/", AttendanceListCreateView.as_view(), name="employees-attendance"),
    path("payroll/", PayrollListCreateView.as_view(), name="employees-payroll"),
    path("<uuid:id>/", EmployeeDetailView.as_view(), name="employees-detail"),
]
