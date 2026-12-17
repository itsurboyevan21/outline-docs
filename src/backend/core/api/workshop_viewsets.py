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
            else {"settings": {}, "about": "", "updated_at": None}
        )

    def patch(self, request):
        """Change the "how I write" text of the user: theirs to edit freely."""
        serializer = workshop_serializers.WorkshopProfileSerializer(
            data=request.data, partial=True
        )
        serializer.is_valid(raise_exception=True)
        profile, _created = models.WorkshopProfile.objects.get_or_create(
            user=request.user
        )
        if "about" in serializer.validated_data:
            profile.about = serializer.validated_data["about"]
            profile.save()
        return drf.response.Response(
            workshop_serializers.WorkshopProfileSerializer(profile).data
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


class WorkshopProposalViewSet(
    mixins.ListModelMixin, mixins.CreateModelMixin, viewsets.GenericViewSet
):
    """
    The changes suggested to the logged-in user and waiting for them. An
    agent proposes through MCP, the interview of the editor through here.
    """

    permission_classes = [permissions.IsAuthenticated]
    pagination_class = None
    serializer_class = workshop_serializers.WorkshopProposalSerializer
    queryset = models.WorkshopProposal.objects.all()

    def get_queryset(self):
        """Limit to the pending proposals of the logged-in user."""
        return self.queryset.filter(
            user=self.request.user, status=models.WorkshopProposal.Status.PENDING
        )

    def create(self, request, *args, **kwargs):
        """Note a proposal made in the editor, on the writer's own model."""
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        try:
            proposal = workshop.propose(
                request.user,
                data["summary"],
                data.get("switches", []),
                reason=data.get("reason", ""),
                about=data.get("about"),
                recipes=data.get("recipes", []),
            )
        except workshop.InvalidProposal as error:
            raise drf.exceptions.ValidationError({"detail": str(error)}) from error
        return drf.response.Response(
            self.get_serializer(proposal).data, status=drf.status.HTTP_201_CREATED
        )

    @drf.decorators.action(detail=True, methods=["post"])
    def keep(self, request, *args, **kwargs):
        """Keep the proposal: it becomes a change of the history."""
        profile = workshop.keep(self.get_object())
        return drf.response.Response(
            workshop_serializers.WorkshopProfileSerializer(profile).data
        )

    @drf.decorators.action(detail=True, methods=["post"])
    def drop(self, request, *args, **kwargs):
        """Drop the proposal: nothing changes."""
        proposal = self.get_object()
        proposal.status = models.WorkshopProposal.Status.DROPPED
        proposal.save()
        return drf.response.Response(status=drf.status.HTTP_204_NO_CONTENT)
