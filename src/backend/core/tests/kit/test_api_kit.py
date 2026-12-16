"""Test the writing kit API: shelf, logo bank, charts, style packs, trail."""

import pytest
from rest_framework.test import APIClient

from core import factories, models

pytestmark = pytest.mark.django_db

PNG = "data:image/png;base64,iVBORw0KGgo="


def login(user=None):
    """A client logged in as a (new) user."""
    user = user or factories.UserFactory()
    client = APIClient()
    client.force_login(user)
    return client, user


def dataset(**kwargs):
    """A dataset as the frontend sends it."""
    return {
        "kind": "dataset",
        "name": "Cloud revenue",
        "source": "Company filings",
        "columns": ["Company", "Revenue 2025 ($bn)"],
        "rows": [["AWS", 128.7], ["Azure", 105], ["Google Cloud", None]],
        **kwargs,
    }


@pytest.mark.parametrize(
    "path", ["shelf", "logos", "charts", "style-packs", "agent-tokens"]
)
def test_api_kit_anonymous(path):
    """The writing kit is for signed-in writers only."""
    response = APIClient().get(f"/api/v1.0/{path}/")
    assert response.status_code == 401


def test_api_kit_shelf_library_and_document():
    """A source is on the shelf of a post or in the permanent library."""
    client, user = login()
    document = factories.DocumentFactory(users=[(user, "owner")])
    other_document = factories.DocumentFactory(users=[(user, "owner")])

    library = client.post("/api/v1.0/shelf/", dataset(), format="json")
    assert library.status_code == 201, library.json()
    assert library.json()["rows"][2] == ["Google Cloud", None]
    on_post = client.post(
        "/api/v1.0/shelf/",
        dataset(name="Post only", document=str(document.id)),
        format="json",
    )
    assert on_post.status_code == 201
    client.post(
        "/api/v1.0/shelf/",
        dataset(name="Elsewhere", document=str(other_document.id)),
        format="json",
    )

    def names(response):
        return sorted(source["name"] for source in response.json())

    assert len(client.get("/api/v1.0/shelf/").json()) == 3
    assert names(client.get(f"/api/v1.0/shelf/?document={document.id}")) == [
        "Post only"
    ]
    assert names(client.get(f"/api/v1.0/shelf/?document={document.id}&library=1")) == [
        "Cloud revenue",
        "Post only",
    ]
    assert names(client.get("/api/v1.0/shelf/?document=none")) == ["Cloud revenue"]
    assert client.get("/api/v1.0/shelf/?document=nope").json() == []


def test_api_kit_shelf_private():
    """A writer never sees or changes the sources of another."""
    client, _user = login()
    source = models.ShelfSource.objects.create(
        user=factories.UserFactory(), name="Secret"
    )

    assert client.get("/api/v1.0/shelf/").json() == []
    assert client.get(f"/api/v1.0/shelf/{source.id}/").status_code == 404
    assert client.delete(f"/api/v1.0/shelf/{source.id}/").status_code == 404
    assert (
        client.patch(
            f"/api/v1.0/shelf/{source.id}/", {"name": "Mine"}, format="json"
        ).status_code
        == 404
    )


def test_api_kit_shelf_document_needs_edit_right():
    """A source cannot be put on the shelf of a post one cannot edit."""
    client, user = login()
    document = factories.DocumentFactory(
        users=[(user, "reader")], link_reach="restricted"
    )

    response = client.post(
        "/api/v1.0/shelf/", dataset(document=str(document.id)), format="json"
    )

    assert response.status_code == 400
    assert models.ShelfSource.objects.exists() is False


def test_api_kit_shelf_rejects_nested_cells():
    """Cells are plain values."""
    client, _user = login()
    response = client.post(
        "/api/v1.0/shelf/", dataset(rows=[["AWS", {"a": 1}]]), format="json"
    )
    assert response.status_code == 400


def test_api_kit_logos():
    """Logos are images, unique by name whatever the case."""
    client, _user = login()

    created = client.post(
        "/api/v1.0/logos/",
        {"name": "Meta", "aliases": ["Facebook"], "light": PNG},
        format="json",
    )
    assert created.status_code == 201, created.json()

    same = client.post(
        "/api/v1.0/logos/", {"name": "meta", "light": PNG}, format="json"
    )
    assert same.status_code == 400

    no_image = client.post("/api/v1.0/logos/", {"name": "Nvidia"}, format="json")
    assert no_image.status_code == 400

    not_an_image = client.post(
        "/api/v1.0/logos/",
        {"name": "Evil", "light": "data:text/html;base64,PHNjcmlwdD4="},
        format="json",
    )
    assert not_an_image.status_code == 400

    renamed = client.patch(
        f"/api/v1.0/logos/{created.json()['id']}/", {"name": "Meta"}, format="json"
    )
    assert renamed.status_code == 200


def test_api_kit_charts():
    """Charts are kept with their data and recipe, per writer."""
    client, user = login()
    document = factories.DocumentFactory(users=[(user, "owner")])
    source = models.ShelfSource.objects.create(user=user, name="Mine")
    foreign = models.ShelfSource.objects.create(
        user=factories.UserFactory(), name="Theirs"
    )

    response = client.post(
        "/api/v1.0/charts/",
        {
            "document": str(document.id),
            "shelf_source": str(source.id),
            "route": "agent",
            "passage": "Cloud growth is slowing.",
            "data": {"columns": ["a"], "rows": [[1]]},
        },
        format="json",
    )
    assert response.status_code == 201, response.json()
    assert response.json()["status"] == "pending"

    assert (
        client.post(
            "/api/v1.0/charts/", {"shelf_source": str(foreign.id)}, format="json"
        ).status_code
        == 400
    )

    chart_id = response.json()["id"]
    done = client.patch(
        f"/api/v1.0/charts/{chart_id}/",
        {"status": "done", "svg": "<svg></svg>", "image_url": "/media/x.png"},
        format="json",
    )
    assert done.status_code == 200
    assert len(client.get("/api/v1.0/charts/?status=pending").json()) == 0
    assert len(client.get(f"/api/v1.0/charts/?document={document.id}").json()) == 1

    other, _ = login()
    assert other.get("/api/v1.0/charts/").json() == []


def test_api_kit_style_packs_one_active():
    """Activating a pack deactivates the others of the same writer only."""
    client, user = login()
    theirs = models.StylePack.objects.create(
        user=factories.UserFactory(), name="Theirs", is_active=True
    )

    first = client.post(
        "/api/v1.0/style-packs/",
        {"name": "Leverage", "skill": "# Skill", "is_active": True},
        format="json",
    ).json()
    second = client.post(
        "/api/v1.0/style-packs/", {"name": "Other", "is_active": True}, format="json"
    ).json()

    active = models.StylePack.objects.filter(user=user, is_active=True)
    assert [str(pack.id) for pack in active] == [second["id"]]
    assert first["is_active"] is True
    theirs.refresh_from_db()
    assert theirs.is_active is True


def test_api_kit_agent_tokens():
    """The key of a token is shown once, and only its hash is stored."""
    client, user = login()

    created = client.post("/api/v1.0/agent-tokens/", {"name": "Claude"}, format="json")
    assert created.status_code == 201
    key = created.json()["key"]
    assert key.startswith("docs_")

    token = models.AgentToken.objects.get(user=user)
    assert token.key_hash == models.AgentToken.hash_key(key)
    assert key not in str(client.get("/api/v1.0/agent-tokens/").json())

    other, _ = login()
    assert other.delete(f"/api/v1.0/agent-tokens/{token.id}/").status_code == 404
    assert client.delete(f"/api/v1.0/agent-tokens/{token.id}/").status_code == 204


def test_api_kit_trail():
    """The source trail of a draft is private to each of its editors."""
    client, user = login()
    document = factories.DocumentFactory(
        users=[(user, "editor")], link_reach="restricted"
    )
    url = f"/api/v1.0/documents/{document.id}/trail/"
    entry = {
        "id": "t1",
        "block_ids": ["b1"],
        "kind": "dataset",
        "ref": "abc",
        "label": "Cloud revenue",
        "text": "AWS 128.7",
    }

    assert client.get(url).json()["entries"] == []
    assert client.put(url, {"entries": [entry]}, format="json").status_code == 200
    assert (
        client.put(url, {"entries": [entry, entry]}, format="json").status_code == 200
    )
    assert len(client.get(url).json()["entries"]) == 2
    assert models.DocumentTrail.objects.count() == 1

    reader, reader_user = login()
    factories.UserDocumentAccessFactory(
        document=document, user=reader_user, role="reader"
    )
    assert reader.get(url).status_code == 403
    assert APIClient().get(url).status_code == 401

    editor, editor_user = login()
    factories.UserDocumentAccessFactory(
        document=document, user=editor_user, role="editor"
    )
    assert editor.get(url).json()["entries"] == []
