"""Serializers of the writing kit: shelf, logo bank, charts, style packs, trail."""

import json
import re

from django.utils.translation import gettext_lazy as _

from rest_framework import serializers

from core import models

SHELF_MAX_ROWS = 5000
SHELF_MAX_COLUMNS = 60
SHELF_MAX_BYTES = 3 * 1024 * 1024
SHELF_MAX_TEXT = 400_000
LOGO_MAX_BYTES = 400 * 1024
CHART_MAX_SVG_BYTES = 2 * 1024 * 1024
TRAIL_MAX_ENTRIES = 2000

LOGO_DATA_URL = re.compile(
    r"^data:image/(png|jpeg|webp|svg\+xml);base64,[A-Za-z0-9+/=]+$"
)


def json_size(value):
    """Bytes a value takes once stored."""
    return len(json.dumps(value))


class ShelfSourceSerializer(serializers.ModelSerializer):
    """A dataset or research document of the writer's shelf or library."""

    columns = serializers.ListField(
        child=serializers.CharField(max_length=200, allow_blank=True),
        required=False,
        max_length=SHELF_MAX_COLUMNS,
    )
    rows = serializers.ListField(
        child=serializers.ListField(
            child=serializers.JSONField(allow_null=True),
            max_length=SHELF_MAX_COLUMNS,
        ),
        required=False,
        max_length=SHELF_MAX_ROWS,
    )
    text = serializers.CharField(
        required=False, allow_blank=True, max_length=SHELF_MAX_TEXT
    )
    description = serializers.CharField(
        required=False, allow_blank=True, max_length=2000
    )

    class Meta:
        model = models.ShelfSource
        fields = [
            "id",
            "document",
            "kind",
            "name",
            "description",
            "source",
            "columns",
            "rows",
            "text",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["id", "created_at", "updated_at"]

    def validate_document(self, document):
        """A source can only sit on the shelf of a post its user can edit."""
        if document is None:
            return document
        user = self.context["request"].user
        if not document.get_abilities(user).get("update"):
            raise serializers.ValidationError(
                _("You cannot edit this document.")
            )
        return document

    def validate_rows(self, rows):
        """Cells are plain values, and the table stays small enough to load."""
        for row in rows:
            for cell in row:
                if isinstance(cell, (dict, list)):
                    raise serializers.ValidationError(
                        _("A cell must be a text, a number or empty.")
                    )
        if json_size(rows) > SHELF_MAX_BYTES:
            raise serializers.ValidationError(_("This dataset is too large."))
        return rows


class LogoSerializer(serializers.ModelSerializer):
    """A logo of the logo bank."""

    aliases = serializers.ListField(
        child=serializers.CharField(max_length=100), required=False, max_length=20
    )

    class Meta:
        model = models.Logo
        fields = ["id", "name", "aliases", "light", "dark", "created_at", "updated_at"]
        read_only_fields = ["id", "created_at", "updated_at"]

    def _validate_image(self, value):
        if not value:
            return value
        if len(value) > LOGO_MAX_BYTES * 4 // 3 + 100:
            raise serializers.ValidationError(_("This logo is too large."))
        if not LOGO_DATA_URL.match(value):
            raise serializers.ValidationError(
                _("A logo must be a PNG, JPEG, WebP or SVG image.")
            )
        return value

    def validate_light(self, value):
        """Check the version of the logo for light backgrounds."""
        return self._validate_image(value)

    def validate_dark(self, value):
        """Check the version of the logo for dark backgrounds."""
        return self._validate_image(value)

    def validate(self, attrs):
        """A logo has at least one image, and a name unique in the bank."""
        light = attrs.get("light", getattr(self.instance, "light", ""))
        dark = attrs.get("dark", getattr(self.instance, "dark", ""))
        if not light and not dark:
            raise serializers.ValidationError(
                {"light": _("Add the image of the logo.")}
            )
        name = attrs.get("name")
        if name:
            same_name = models.Logo.objects.filter(
                user=self.context["request"].user, name__iexact=name
            )
            if self.instance:
                same_name = same_name.exclude(pk=self.instance.pk)
            if same_name.exists():
                raise serializers.ValidationError(
                    {"name": _("You already have a logo with this name.")}
                )
        return attrs


class ChartSerializer(serializers.ModelSerializer):
    """A chart of the chart library, or a request for one."""

    svg = serializers.CharField(
        required=False, allow_blank=True, max_length=CHART_MAX_SVG_BYTES
    )
    passage = serializers.CharField(
        required=False, allow_blank=True, max_length=20000
    )
    note = serializers.CharField(required=False, allow_blank=True, max_length=2000)
    outline_item_text = serializers.CharField(
        required=False, allow_blank=True, max_length=20000
    )
    error = serializers.CharField(required=False, allow_blank=True, max_length=2000)
    missing_logos = serializers.ListField(
        child=serializers.CharField(max_length=100), required=False, max_length=50
    )

    class Meta:
        model = models.Chart
        fields = [
            "id",
            "document",
            "shelf_source",
            "status",
            "route",
            "title",
            "passage",
            "note",
            "outline_item_id",
            "outline_item_text",
            "data",
            "svg",
            "image_url",
            "missing_logos",
            "error",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["id", "created_at", "updated_at"]

    def validate_document(self, document):
        """A chart can only be tied to a post its user can edit."""
        if document is None:
            return document
        user = self.context["request"].user
        if not document.get_abilities(user).get("update"):
            raise serializers.ValidationError(
                _("You cannot edit this document.")
            )
        return document

    def validate_shelf_source(self, source):
        """A chart can only cite a source of its own user."""
        if source is not None and source.user_id != self.context["request"].user.id:
            raise serializers.ValidationError(_("Unknown source."))
        return source

    def validate_data(self, data):
        """Keep the data of a chart small."""
        if not isinstance(data, dict):
            raise serializers.ValidationError(_("The data must be an object."))
        if json_size(data) > SHELF_MAX_BYTES:
            raise serializers.ValidationError(_("This dataset is too large."))
        return data


class StylePackSerializer(serializers.ModelSerializer):
    """A style pack: the writer's chart skill and post template."""

    skill = serializers.CharField(required=False, allow_blank=True, max_length=200_000)
    post_template = serializers.CharField(
        required=False, allow_blank=True, max_length=200_000
    )

    class Meta:
        model = models.StylePack
        fields = [
            "id",
            "name",
            "skill",
            "post_template",
            "is_active",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["id", "created_at", "updated_at"]


class TrailEntrySerializer(serializers.Serializer):
    """One link between blocks of the draft and where they come from."""

    id = serializers.CharField(max_length=64)
    block_ids = serializers.ListField(
        child=serializers.CharField(max_length=64), max_length=100
    )
    kind = serializers.ChoiceField(choices=["outline", "dataset", "chart"])
    ref = serializers.CharField(max_length=100, allow_blank=True)
    label = serializers.CharField(max_length=500, allow_blank=True)
    text = serializers.CharField(max_length=20000, allow_blank=True)
    at = serializers.CharField(max_length=40, allow_blank=True, required=False)


class DocumentTrailSerializer(serializers.ModelSerializer):
    """The private source trail of the current user on a document."""

    entries = TrailEntrySerializer(many=True)

    class Meta:
        model = models.DocumentTrail
        fields = ["id", "entries", "updated_at"]
        read_only_fields = ["id", "updated_at"]

    def validate_entries(self, entries):
        """Keep the latest entries when the trail grows too long."""
        return entries[-TRAIL_MAX_ENTRIES:]


class AgentTokenSerializer(serializers.ModelSerializer):
    """A token for the writer's agent. Its key is only given at creation."""

    class Meta:
        model = models.AgentToken
        fields = ["id", "name", "prefix", "last_used_at", "created_at"]
        read_only_fields = ["id", "prefix", "last_used_at", "created_at"]
