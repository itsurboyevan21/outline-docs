"""API endpoints of the writing kit: shelf, logo bank, charts, style packs."""

from django.db.models import Q

import rest_framework as drf
from rest_framework import mixins, viewsets

from core import models

from . import kit_serializers, permissions

# pylint: disable=too-many-ancestors


class OwnedViewSet(viewsets.ModelViewSet):
    """Resources private to their user: a writer only ever sees their own."""

    permission_classes = [permissions.IsAuthenticated]
    pagination_class = None

    def get_queryset(self):
        """Limit to the resources of the logged-in user."""
        return self.queryset.filter(user=self.request.user)

    def perform_create(self, serializer):
        """Attach the resource to the logged-in user."""
        serializer.save(user=self.request.user)


class DocumentScopedMixin:
    """
    Filter on `?document=<id>`: the resources of that post and, with
    `&library=1`, those tied to no post. `?document=none` lists the latter.
    """

    def get_queryset(self):
        """Apply the document filter of the query string."""
        queryset = super().get_queryset()
        document = self.request.query_params.get("document")
        if not document or self.action != "list":
            return queryset
        if document == "none":
            return queryset.filter(document__isnull=True)
        try:
            scoped = Q(document_id=drf.fields.UUIDField().to_internal_value(document))
        except drf.exceptions.ValidationError:
            return queryset.none()
        if self.request.query_params.get("library"):
            scoped |= Q(document__isnull=True)
        return queryset.filter(scoped)


class ShelfSourceViewSet(DocumentScopedMixin, OwnedViewSet):
    """Datasets and research documents of the writer."""

    queryset = models.ShelfSource.objects.all()
    serializer_class = kit_serializers.ShelfSourceSerializer


class LogoViewSet(OwnedViewSet):
    """The writer's logo bank."""

    queryset = models.Logo.objects.all()
    serializer_class = kit_serializers.LogoSerializer


class ChartViewSet(DocumentScopedMixin, OwnedViewSet):
    """The writer's chart library and chart requests."""

    queryset = models.Chart.objects.all()
    serializer_class = kit_serializers.ChartSerializer

    def get_queryset(self):
        """Filter on `?status=`."""
        queryset = super().get_queryset()
        status = self.request.query_params.get("status")
        if status and self.action == "list":
            queryset = queryset.filter(status=status)
        return queryset


class StylePackViewSet(OwnedViewSet):
    """The writer's style packs."""

    queryset = models.StylePack.objects.all()
    serializer_class = kit_serializers.StylePackSerializer


class AgentTokenViewSet(
    mixins.ListModelMixin,
    mixins.CreateModelMixin,
    mixins.DestroyModelMixin,
    viewsets.GenericViewSet,
):
    """Tokens the writer hands to their own agent."""

    permission_classes = [permissions.IsAuthenticated]
    pagination_class = None
    serializer_class = kit_serializers.AgentTokenSerializer
    queryset = models.AgentToken.objects.all()

    def get_queryset(self):
        """Limit to the tokens of the logged-in user."""
        return self.queryset.filter(user=self.request.user)

    def create(self, request, *args, **kwargs):
        """Issue a token. Its key is in this response and nowhere else."""
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        token, key = models.AgentToken.issue(
            request.user, serializer.validated_data["name"]
        )
        return drf.response.Response(
            {**self.get_serializer(token).data, "key": key},
            status=drf.status.HTTP_201_CREATED,
        )
