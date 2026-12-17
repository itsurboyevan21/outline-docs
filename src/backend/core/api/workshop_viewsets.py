"""API endpoints of the workshop: how a writer has set the editor up."""

import rest_framework as drf
from rest_framework import mixins, views, viewsets

from core import models
from core.services import workshop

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
        """Replace the settings of the user, and note it in their history."""
        serializer = workshop_serializers.WorkshopProfileSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        profile, _change = workshop.apply(
            request.user,
            serializer.validated_data["settings"],
            serializer.validated_data.get("summary") or "Changed the settings",
        )
        return drf.response.Response(
            workshop_serializers.WorkshopProfileSerializer(profile).data
        )


class WorkshopChangeViewSet(mixins.ListModelMixin, viewsets.GenericViewSet):
    """
    The history of the settings of the logged-in user, newest first, and the
    two ways back: undo one change, or restore the setup as one left it.
    """

    permission_classes = [permissions.IsAuthenticated]
    pagination_class = None
    serializer_class = workshop_serializers.WorkshopChangeSerializer
    queryset = models.WorkshopChange.objects.all()

    def get_queryset(self):
        """Limit to the changes of the logged-in user."""
        return self.queryset.filter(user=self.request.user)

    def _answer(self, profile):
        return drf.response.Response(
            workshop_serializers.WorkshopProfileSerializer(profile).data
        )

    @drf.decorators.action(detail=True, methods=["post"])
    def undo(self, request, *args, **kwargs):
        """Take this change back out of the current settings."""
        try:
            profile, _change = workshop.undo(self.get_object())
        except workshop.NothingToUndo:
            return drf.response.Response(
                {"detail": "Everything this change did was changed again since."},
                status=drf.status.HTTP_409_CONFLICT,
            )
        return self._answer(profile)

    @drf.decorators.action(detail=True, methods=["post"])
    def restore(self, request, *args, **kwargs):
        """Put the settings back as they were right after this change."""
        profile, _change = workshop.restore(self.get_object())
        return self._answer(profile)
