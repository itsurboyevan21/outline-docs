"""Test the MCP endpoint of the writing kit."""

import json

import pytest
from rest_framework.test import APIClient

from core import factories, models

pytestmark = pytest.mark.django_db

URL = "/api/v1.0/mcp/"
SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"></svg>'


@pytest.fixture(name="agent")
def agent_fixture():
    """A user and a function calling the MCP endpoint with their token."""
    user = factories.UserFactory()
    _token, key = models.AgentToken.issue(user, "Claude")
    client = APIClient()

    def call(method, params=None, **extra):
        return client.post(
            URL,
            {"jsonrpc": "2.0", "id": 1, "method": method, "params": params or {}},
            format="json",
            HTTP_AUTHORIZATION=f"Bearer {key}",
            **extra,
        )

    def tool(name, arguments=None):
        result = call(
            "tools/call", {"name": name, "arguments": arguments or {}}
        ).json()["result"]
        text = result["content"][0]["text"]
        return (text if result["isError"] else json.loads(text)), result["isError"]

    return user, call, tool, key


def test_api_mcp_requires_token():
    """Without a valid agent token, nothing is served."""
    body = {"jsonrpc": "2.0", "id": 1, "method": "tools/list"}
    assert APIClient().post(URL, body, format="json").status_code == 401
    assert (
        APIClient()
        .post(URL, body, format="json", HTTP_AUTHORIZATION="Bearer docs_nope")
        .status_code
        == 401
    )
    assert APIClient().post(f"{URL}docs_nope/", body, format="json").status_code == 401


def test_api_mcp_session_cookie_is_not_enough():
    """A logged-in browser cannot drive the endpoint: it has no CSRF guard."""
    client = APIClient()
    client.force_login(factories.UserFactory())
    response = client.post(
        URL, {"jsonrpc": "2.0", "id": 1, "method": "tools/list"}, format="json"
    )
    assert response.status_code == 401


def test_api_mcp_handshake(agent):
    """Initialize, notifications, tool list, and the key in the URL."""
    user, call, _tool, key = agent

    response = call("initialize", {"protocolVersion": "2025-06-18"})
    assert response.status_code == 200
    assert response.json()["result"]["capabilities"] == {"tools": {}}

    notification = APIClient().post(
        f"{URL}{key}/",
        {"jsonrpc": "2.0", "method": "notifications/initialized"},
        format="json",
    )
    assert notification.status_code == 202

    names = [tool["name"] for tool in call("tools/list").json()["result"]["tools"]]
    assert "submit_chart" in names and "get_logo" in names

    assert call("nope").json()["error"]["code"] == -32601
    assert APIClient().get(URL).status_code == 405
    assert models.AgentToken.objects.get(user=user).last_used_at is not None


def test_api_mcp_sources_are_private(agent):
    """The agent reads the sources of its writer, never those of others."""
    user, _call, tool, _key = agent
    mine = models.ShelfSource.objects.create(
        user=user, name="Mine", columns=["a"], rows=[[1], [2], [3]]
    )
    theirs = models.ShelfSource.objects.create(
        user=factories.UserFactory(), name="Theirs"
    )

    listed, _ = tool("list_sources")
    assert [source["name"] for source in listed] == ["Mine"]

    read, _ = tool("get_source", {"id": str(mine.id), "max_rows": 2})
    assert read["rows"] == [[1], [2]] and read["truncated"] is True

    error, is_error = tool("get_source", {"id": str(theirs.id)})
    assert is_error and "No source" in error
    _error, is_error = tool("get_source", {"id": "not-a-uuid"})
    assert is_error


def test_api_mcp_logos(agent):
    """A logo is found by name or alias; a missing one is never invented."""
    user, _call, tool, _key = agent
    models.Logo.objects.create(
        user=user, name="Meta", aliases=["Facebook"], light="data:image/png;base64,AA=="
    )

    found, is_error = tool("get_logo", {"name": "facebook"})
    assert not is_error and found["href"] == "logo:Meta"

    error, is_error = tool("get_logo", {"name": "Nvidia"})
    assert is_error and "Do not invent" in error


def test_api_mcp_chart_requests(agent):
    """The agent sees pending requests for it, answers them, or adds charts."""
    user, _call, tool, _key = agent
    request = models.Chart.objects.create(
        user=user, route="agent", passage="Cloud growth is slowing."
    )
    models.Chart.objects.create(user=user, route="key")
    foreign = models.Chart.objects.create(user=factories.UserFactory(), route="agent")

    listed, _ = tool("list_chart_requests")
    assert [chart["id"] for chart in listed["requests"]] == [str(request.id)]

    _error, is_error = tool("submit_chart", {"svg": "not a chart"})
    assert is_error
    _error, is_error = tool(
        "submit_chart", {"svg": SVG.replace("></svg>", "><script>x</script></svg>")}
    )
    assert is_error
    _error, is_error = tool("submit_chart", {"svg": SVG, "request_id": str(foreign.id)})
    assert is_error

    answer, is_error = tool(
        "submit_chart", {"svg": SVG, "request_id": str(request.id), "title": "Cloud"}
    )
    assert not is_error and answer["status"] == "done"
    request.refresh_from_db()
    assert request.svg == SVG and request.title == "Cloud"

    _added, is_error = tool("submit_chart", {"svg": SVG, "data": {"rows": []}})
    assert not is_error
    assert models.Chart.objects.filter(user=user, status="done").count() == 2

    document = factories.DocumentFactory(link_reach="restricted")
    _error, is_error = tool(
        "submit_chart", {"svg": SVG, "document_id": str(document.id)}
    )
    assert is_error

    failing = models.Chart.objects.create(user=user, route="agent")
    tool("fail_chart_request", {"request_id": str(failing.id), "reason": "No data"})
    failing.refresh_from_db()
    assert failing.status == "failed" and failing.error == "No data"


def test_api_mcp_outline_and_style_pack(agent):
    """The agent reads the outline and the style pack of its writer only."""
    user, _call, tool, _key = agent
    document = factories.DocumentFactory(users=[(user, "owner")])
    models.DocumentOutline.objects.create(
        user=user,
        document=document,
        items=[{"id": "a", "kind": "data", "text": "Up 10%", "context": "Growth"}],
        used_item_ids=["a"],
    )
    other_document = factories.DocumentFactory()
    models.DocumentOutline.objects.create(
        user=factories.UserFactory(), document=other_document, items=[]
    )

    outlines, _ = tool("list_outlines")
    assert [outline["document_id"] for outline in outlines] == [str(document.id)]
    points, _ = tool("get_outline", {"document_id": str(document.id)})
    assert points == [
        {"id": "a", "kind": "data", "section": "Growth", "text": "Up 10%", "used": True}
    ]
    _error, is_error = tool("get_outline", {"document_id": str(other_document.id)})
    assert is_error

    _error, is_error = tool("get_style_pack")
    assert is_error
    models.StylePack.objects.create(user=user, name="Leverage", skill="# Skill")
    pack, _ = tool("get_style_pack")
    assert pack["chart_skill"] == "# Skill"
