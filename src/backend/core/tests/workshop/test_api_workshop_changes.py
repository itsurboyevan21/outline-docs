"""Test the workshop history API: list, undo one change, restore a setup."""

import pytest
from rest_framework.test import APIClient

from core import factories, models
from core.services import workshop

pytestmark = pytest.mark.django_db

PROFILE = "/api/v1.0/workshop/profile/"
CHANGES = "/api/v1.0/workshop/changes/"
P = "how-evan-writes"


def off(*features, **extra):
    """Settings with these features of the first package off."""
    return {
        "schema": 1,
        "packages": {P: {"features": dict.fromkeys(features, False)}}
        if features
        else {},
        **extra,
    }


def login(user=None):
    """A client logged in as a (new) user."""
    user = user or factories.UserFactory()
    client = APIClient()
    client.force_login(user)
    return client, user


def put(client, settings, summary="Changed"):
    """Replace the settings, as the workshop does."""
    response = client.put(
        PROFILE, {"settings": settings, "summary": summary}, format="json"
    )
    assert response.status_code == 200
    return response


def current(client):
    """The settings of the user right now."""
    return client.get(PROFILE).json()["settings"]


def test_api_workshop_changes_anonymous():
    """The history is for signed-in writers only."""
    assert APIClient().get(CHANGES).status_code == 401
    assert (
        APIClient()
        .post(f"{CHANGES}{'0' * 8}-0000-4000-8000-{'0' * 12}/undo/")
        .status_code
        == 401
    )


def test_api_workshop_changes_list():
    """A writer lists their own changes, newest first, without the settings."""
    client, _user = login()
    put(client, off("charts"), "Turned Charts off")
    put(client, off("charts", "check"), "Turned Checks off")
    other, _other_user = login()
    put(other, off("pull"), "Not yours")

    response = client.get(CHANGES)

    assert response.status_code == 200
    changes = response.json()
    assert [(c["number"], c["summary"]) for c in changes] == [
        (2, "Turned Checks off"),
        (1, "Turned Charts off"),
    ]
    assert set(changes[0]) == {
        "id",
        "number",
        "summary",
        "source",
        "kind",
        "target_number",
        "created_at",
    }


def test_api_workshop_changes_undo_one_keeps_the_later_ones():
    """Undoing an old change leaves what was done after it."""
    client, _user = login()
    put(client, off("charts"), "Turned Charts off")
    put(client, off("charts", "check"), "Turned Checks off")
    first = client.get(CHANGES).json()[1]

    response = client.post(f"{CHANGES}{first['id']}/undo/")

    assert response.status_code == 200
    assert response.json()["settings"] == off("check")
    assert current(client) == off("check")
    latest = client.get(CHANGES).json()[0]
    assert (latest["number"], latest["kind"], latest["target_number"]) == (3, "undo", 1)
    assert latest["summary"] == "Turned Charts off"


def test_api_workshop_changes_undo_leaves_nothing_behind():
    """Undoing the only change gives back settings equal to the first ones."""
    client, _user = login()
    put(client, off(), "Opened the workshop")
    put(client, off("charts"), "Turned Charts off")
    change = client.get(CHANGES).json()[0]

    client.post(f"{CHANGES}{change['id']}/undo/")

    assert current(client) == off()


def test_api_workshop_changes_undo_what_was_changed_again():
    """A value changed again since is more recent: undo does not touch it."""
    client, _user = login()
    put(client, off("charts"), "Turned Charts off")
    put(client, off(), "Turned Charts on")
    first = client.get(CHANGES).json()[1]

    response = client.post(f"{CHANGES}{first['id']}/undo/")

    assert response.status_code == 409
    assert current(client) == off()
    assert len(client.get(CHANGES).json()) == 2


def test_api_workshop_changes_undo_an_undo():
    """An undo is a change like another: it can be undone."""
    client, _user = login()
    put(client, off("charts"), "Turned Charts off")
    first = client.get(CHANGES).json()[0]
    client.post(f"{CHANGES}{first['id']}/undo/")
    undo = client.get(CHANGES).json()[0]

    client.post(f"{CHANGES}{undo['id']}/undo/")

    assert current(client) == off("charts")


def test_api_workshop_changes_restore():
    """Restoring puts the whole setup back as a change left it."""
    client, _user = login()
    put(client, off("charts"), "Turned Charts off")
    put(client, off("charts", "check"), "Turned Checks off")
    put(client, off("pull", hotkeys={"chart": "g"}), "Much later")
    first = client.get(CHANGES).json()[2]

    response = client.post(f"{CHANGES}{first['id']}/restore/")

    assert response.status_code == 200
    assert current(client) == off("charts")
    latest = client.get(CHANGES).json()[0]
    assert (latest["kind"], latest["target_number"]) == ("restore", 1)


def test_api_workshop_changes_private():
    """A writer cannot undo or restore a change of another one."""
    client, _user = login()
    put(client, off("charts"))
    change = client.get(CHANGES).json()[0]
    other, _other_user = login()

    assert other.post(f"{CHANGES}{change['id']}/undo/").status_code == 404
    assert other.post(f"{CHANGES}{change['id']}/restore/").status_code == 404
    assert current(client) == off("charts")


def test_api_workshop_changes_are_capped(monkeypatch):
    """Only the latest entries are kept."""
    monkeypatch.setattr(models.WorkshopChange, "MAX_PER_USER", 3)
    client, user = login()

    for count in range(5):
        put(client, off(notes=count))

    numbers = models.WorkshopChange.objects.filter(user=user).values_list(
        "number", flat=True
    )
    assert list(numbers) == [5, 4, 3]


@pytest.mark.parametrize(
    "before,after,now,expected",
    [
        # A value set, then taken back
        ({}, {"a": 1}, {"a": 1, "b": 2}, {"b": 2}),
        # A value removed, then put back
        ({"a": 1}, {}, {"b": 2}, {"a": 1, "b": 2}),
        # A value replaced
        ({"a": 1}, {"a": 2}, {"a": 2}, {"a": 1}),
        # Objects the change created go with it, the others stay
        ({"x": {}}, {"x": {"y": {"z": 1}}}, {"x": {"y": {"z": 1}}}, {"x": {}}),
        ({}, {"x": {"y": 1}}, {"x": {"y": 1, "k": 2}}, {"x": {"k": 2}}),
        # Lists are values
        ({"l": [1]}, {"l": [1, 2]}, {"l": [1, 2]}, {"l": [1]}),
        # Only what is still as the change left it
        ({}, {"a": 1, "b": 1}, {"a": 5, "b": 1}, {"a": 5}),
    ],
)
def test_services_workshop_without(before, after, now, expected):
    """The tree of settings without what one change did."""
    snapshot = repr(now)

    assert workshop.without(now, before, after) == expected
    assert repr(now) == snapshot
