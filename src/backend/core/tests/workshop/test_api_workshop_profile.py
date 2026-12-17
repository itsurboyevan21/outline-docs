"""Test the workshop profile API: the settings file of a writer."""

import pytest
from rest_framework.test import APIClient

from core import factories, models

pytestmark = pytest.mark.django_db

URL = "/api/v1.0/workshop/profile/"

SETTINGS = {
    "schema": 1,
    "packages": {
        "how-evan-writes": {"enabled": True, "features": {"charts": False}},
    },
}


def login(user=None):
    """A client logged in as a (new) user."""
    user = user or factories.UserFactory()
    client = APIClient()
    client.force_login(user)
    return client, user


@pytest.mark.parametrize("method", ["get", "put"])
def test_api_workshop_profile_anonymous(method):
    """The workshop is for signed-in writers only."""
    response = getattr(APIClient(), method)(URL, {"settings": {}}, format="json")
    assert response.status_code == 401


def test_api_workshop_profile_default():
    """A writer who changed nothing gets empty settings, and no profile."""
    client, _user = login()

    response = client.get(URL)

    assert response.status_code == 200
    assert response.json() == {"settings": {}, "about": "", "updated_at": None}
    assert not models.WorkshopProfile.objects.exists()


def test_api_workshop_profile_replace():
    """Settings are replaced as a whole, and kept as sent."""
    client, user = login()

    response = client.put(URL, {"settings": SETTINGS}, format="json")
    assert response.status_code == 200
    assert response.json()["settings"] == SETTINGS
    assert response.json()["updated_at"]

    response = client.put(URL, {"settings": {"schema": 1}}, format="json")
    assert response.status_code == 200

    assert client.get(URL).json()["settings"] == {"schema": 1}
    assert models.WorkshopProfile.objects.filter(user=user).count() == 1


def test_api_workshop_profile_private():
    """A writer never reads or changes the settings of another one."""
    client, _user = login()
    client.put(URL, {"settings": SETTINGS}, format="json")
    other_client, other = login()

    assert other_client.get(URL).json()["settings"] == {}

    other_client.put(URL, {"settings": {"schema": 1}}, format="json")
    assert client.get(URL).json()["settings"] == SETTINGS
    assert other.workshop_profile.settings == {"schema": 1}


@pytest.mark.parametrize(
    "settings",
    [
        None,
        [],
        "on",
        {"packages": []},
        {"packages": {"how-evan-writes": True}},
        {"packages": {"how-evan-writes": {"enabled": "yes"}}},
        {"packages": {"how-evan-writes": {"features": ["charts"]}}},
        {"packages": {"how-evan-writes": {"features": {"charts": "off"}}}},
        {"notes": "x" * 70000},
    ],
)
def test_api_workshop_profile_invalid(settings):
    """Settings the switches could not rely on are refused."""
    client, _user = login()

    response = client.put(URL, {"settings": settings}, format="json")

    assert response.status_code == 400
    assert not models.WorkshopProfile.objects.exists()


def test_api_workshop_profile_unknown_keys():
    """The frontend may add to the file: what is not checked is kept."""
    client, _user = login()
    settings = {"schema": 2, "hotkeys": {"chart": "mod+shift+g"}, "packages": {}}

    response = client.put(URL, {"settings": settings}, format="json")

    assert response.status_code == 200
    assert client.get(URL).json()["settings"] == settings


def test_api_workshop_profile_history():
    """Each change of the settings leaves an entry, with its sentence."""
    client, user = login()

    client.put(
        URL, {"settings": SETTINGS, "summary": "Turned Charts off"}, format="json"
    )
    client.put(URL, {"settings": SETTINGS, "summary": "Nothing new"}, format="json")
    client.put(URL, {"settings": {"schema": 1}}, format="json")

    changes = list(models.WorkshopChange.objects.filter(user=user))
    assert [(c.number, c.summary, c.source, c.kind) for c in changes] == [
        (2, "Changed the settings", "writer", "change"),
        (1, "Turned Charts off", "writer", "change"),
    ]
    assert changes[1].before == {}
    assert changes[1].after == SETTINGS
