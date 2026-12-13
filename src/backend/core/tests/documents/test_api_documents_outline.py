"""Test the private outline API endpoint of documents."""

import pytest
from rest_framework.test import APIClient

from core import factories, models

pytestmark = pytest.mark.django_db


def make_items(count=2):
    """Build outline items as the frontend sends them."""
    return [
        {
            "id": f"item-{i}",
            "kind": "data",
            "text": f"Revenue grew {i}0% in 2025",
            "context": "Growth",
            "blocks": [
                {
                    "type": "paragraph",
                    "content": [{"type": "text", "text": f"Revenue grew {i}0%"}],
                }
            ],
        }
        for i in range(count)
    ]


def url(document):
    """Url of the outline of a document."""
    return f"/api/v1.0/documents/{document.id!s}/outline/"


@pytest.mark.parametrize("method", ["get", "put", "patch", "delete"])
def test_api_documents_outline_anonymous(method):
    """Anonymous users cannot keep an outline, even on a public editable doc."""
    document = factories.DocumentFactory(link_reach="public", link_role="editor")

    response = getattr(APIClient(), method)(url(document), format="json")

    assert response.status_code == 401
    assert models.DocumentOutline.objects.exists() is False


@pytest.mark.parametrize("role", ["reader", "commenter"])
def test_api_documents_outline_without_edit_right(role):
    """Users who cannot edit the document cannot upload an outline."""
    user = factories.UserFactory()
    document = factories.DocumentFactory(users=[(user, role)], link_reach="restricted")
    client = APIClient()
    client.force_login(user)

    response = client.put(url(document), {"items": make_items()}, format="json")

    assert response.status_code == 403
    assert models.DocumentOutline.objects.exists() is False


def test_api_documents_outline_no_access():
    """A restricted document the user has no access to is not found."""
    user = factories.UserFactory()
    document = factories.DocumentFactory(link_reach="restricted")
    client = APIClient()
    client.force_login(user)

    response = client.put(url(document), {"items": make_items()}, format="json")

    assert response.status_code in (403, 404)
    assert models.DocumentOutline.objects.exists() is False


@pytest.mark.parametrize("role", ["editor", "administrator", "owner"])
def test_api_documents_outline_lifecycle(role):
    """An editor can upload, read, mark items used, replace and delete an outline."""
    user = factories.UserFactory()
    document = factories.DocumentFactory(users=[(user, role)])
    client = APIClient()
    client.force_login(user)

    assert client.get(url(document)).status_code == 204

    response = client.put(
        url(document),
        {"items": make_items(3), "source_name": "outline.md"},
        format="json",
    )
    assert response.status_code == 201
    content = response.json()
    assert content["source_name"] == "outline.md"
    assert [item["id"] for item in content["items"]] == ["item-0", "item-1", "item-2"]
    assert content["used_item_ids"] == []

    # Unknown ids and duplicates are dropped
    response = client.patch(
        url(document),
        {"used_item_ids": ["item-1", "nope", "item-1", "item-2"]},
        format="json",
    )
    assert response.status_code == 200
    assert response.json()["used_item_ids"] == ["item-1", "item-2"]

    response = client.get(url(document))
    assert response.status_code == 200
    assert response.json()["used_item_ids"] == ["item-1", "item-2"]

    # Replacing the outline forgets the used items
    response = client.put(url(document), {"items": make_items(1)}, format="json")
    assert response.status_code == 200
    assert response.json()["used_item_ids"] == []
    assert models.DocumentOutline.objects.count() == 1

    response = client.delete(url(document))
    assert response.status_code == 204
    assert models.DocumentOutline.objects.exists() is False
    assert client.get(url(document)).status_code == 204


def test_api_documents_outline_is_private():
    """Two editors of the same document each have their own outline."""
    alice = factories.UserFactory()
    bob = factories.UserFactory()
    document = factories.DocumentFactory(users=[(alice, "editor"), (bob, "editor")])

    client = APIClient()
    client.force_login(alice)
    assert (
        client.put(url(document), {"items": make_items()}, format="json").status_code
        == 201
    )

    client = APIClient()
    client.force_login(bob)
    assert client.get(url(document)).status_code == 204
    assert client.delete(url(document)).status_code == 204
    assert models.DocumentOutline.objects.filter(user=alice).exists()


def test_api_documents_outline_patch_without_outline():
    """Marking items used before an upload answers 404."""
    user = factories.UserFactory()
    document = factories.DocumentFactory(users=[(user, "editor")])
    client = APIClient()
    client.force_login(user)

    response = client.patch(url(document), {"used_item_ids": []}, format="json")

    assert response.status_code == 404


@pytest.mark.parametrize(
    "items, error",
    [
        ([{"id": "a", "kind": "nope", "text": "", "blocks": []}], "kind"),
        (
            [
                {"id": "a", "kind": "data", "text": "", "blocks": []},
                {"id": "a", "kind": "data", "text": "", "blocks": []},
            ],
            "unique",
        ),
        ([{"id": "a", "kind": "data", "text": "x" * 6_000_000, "blocks": []}], ""),
    ],
)
def test_api_documents_outline_invalid_items(items, error):
    """Malformed outlines are refused."""
    user = factories.UserFactory()
    document = factories.DocumentFactory(users=[(user, "editor")])
    client = APIClient()
    client.force_login(user)

    response = client.put(url(document), {"items": items}, format="json")

    assert response.status_code == 400
    assert error in str(response.json())
    assert models.DocumentOutline.objects.exists() is False


def test_api_documents_outline_too_large():
    """An outline over the size limit is refused."""
    user = factories.UserFactory()
    document = factories.DocumentFactory(users=[(user, "editor")])
    client = APIClient()
    client.force_login(user)
    big_block = {
        "type": "image",
        "props": {"url": "data:image/png;base64," + "A" * 100_000},
    }
    items = [
        {"id": f"i{i}", "kind": "chart", "text": "", "blocks": [big_block]}
        for i in range(60)
    ]

    response = client.put(url(document), {"items": items}, format="json")

    assert response.status_code == 400
    assert "too large" in str(response.json())
