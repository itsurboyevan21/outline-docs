"""API endpoints of the workshop: how a writer has set the editor up."""

import rest_framework as drf
from rest_framework import views

from core import models

from . import permissions, workshop_serializers


class WorkshopProfileView(views.APIView):
    """
    Read or replace the settings file of the logged-in user.

    A writer who never changed anything has no profile: they get empty
    settings, which the frontend reads as "everything by default".
    """

    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        """Return the settings of the user, empty when they have none."""
        profile = models.WorkshopProfile.objects.filter(user=request.user).first()
        return drf.response.Response(
            workshop_serializers.WorkshopProfileSerializer(profile).data
            if profile
            else {"settings": {}, "updated_at": None}
        )

    def put(self, request):
        """Replace the settings of the user."""
        serializer = workshop_serializers.WorkshopProfileSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        profile, _created = models.WorkshopProfile.objects.update_or_create(
            user=request.user,
            defaults={"settings": serializer.validated_data["settings"]},
        )
        return drf.response.Response(
            workshop_serializers.WorkshopProfileSerializer(profile).data
        )
