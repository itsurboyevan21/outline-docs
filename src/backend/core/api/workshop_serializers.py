"""Serializers of the workshop: how a writer has set the editor up."""

import json

from django.utils.translation import gettext_lazy as _

from rest_framework import serializers

from core import models

# A profile is a list of switches: far below this, even with many packages
SETTINGS_MAX_BYTES = 64 * 1024


class WorkshopProfileSerializer(serializers.ModelSerializer):
    """The settings file of the current user."""

    summary = serializers.CharField(
        write_only=True, required=False, allow_blank=True, max_length=300
    )

    class Meta:
        model = models.WorkshopProfile
        fields = ["settings", "summary", "updated_at"]
        read_only_fields = ["updated_at"]

    def validate_settings(self, settings):
        """
        Check the shape the switches rely on, and leave the rest alone: the
        frontend owns the meaning of the file and may add to it.
        """
        if not isinstance(settings, dict):
            raise serializers.ValidationError(_("The settings must be an object."))
        if len(json.dumps(settings)) > SETTINGS_MAX_BYTES:
            raise serializers.ValidationError(_("The settings are too large."))

        packages = settings.get("packages", {})
        if not isinstance(packages, dict):
            raise serializers.ValidationError(_("The packages must be an object."))
        for package in packages.values():
            if not isinstance(package, dict):
                raise serializers.ValidationError(_("A package must be an object."))
            if not isinstance(package.get("enabled", True), bool):
                raise serializers.ValidationError(
                    _("The switch of a package must be true or false.")
                )
            features = package.get("features", {})
            if not isinstance(features, dict) or not all(
                isinstance(value, bool) for value in features.values()
            ):
                raise serializers.ValidationError(
                    _("The switches of the features must be true or false.")
                )
        return settings


class WorkshopChangeSerializer(serializers.ModelSerializer):
    """An entry of the history of a writer's settings."""

    class Meta:
        model = models.WorkshopChange
        fields = [
            "id",
            "number",
            "summary",
            "source",
            "kind",
            "target_number",
            "created_at",
        ]
        read_only_fields = fields
