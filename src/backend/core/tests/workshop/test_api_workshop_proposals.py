"""Test the workshop proposals: an agent proposes, only the writer keeps."""

import json
import re
from pathlib import Path

import pytest
from rest_framework.test import APIClient

from core import factories, models, workshop_packages
from core.services import workshop

pytestmark = pytest.mark.django_db

PROFILE = "/api/v1.0/workshop/profile/"
PROPOSALS = "/api/v1.0/workshop/proposals/"
MCP = "/api/v1.0/mcp/"
P = "how-evan-writes"
CHARTS_OFF = {"package": P, "feature": "charts", "on": False}


def login(user=None):
    """A client logged in as a (new) user."""
    user = user or factories.UserFactory()
    client = APIClient()
    client.force_login(user)
    return client, user


def agent_of(user):
    """A function calling an MCP tool with a token of the user."""
    _token, key = models.AgentToken.issue(user, "Claude")

    def tool(name, arguments=None):
        result = (
            APIClient()
            .post(
                MCP,
                {
                    "jsonrpc": "2.0",
                    "id": 1,
                    "method": "tools/call",
                    "params": {"name": name, "arguments": arguments or {}},
                },
                format="json",
                HTTP_AUTHORIZATION=f"Bearer {key}",
            )
            .json()["result"]
        )
        text = result["content"][0]["text"]
        return (text if result["isError"] else json.loads(text)), result["isError"]

    return tool


def test_workshop_packages_match_the_frontend():
    """The agent is told about the very features the editor switches."""
    path = (
        Path(__file__).parents[4]
        / "frontend/apps/impress/src/features/docs/doc-workshop/packages"
        / "howEvanWrites.ts"
    )
    if not path.exists():
        pytest.skip("The frontend is not next to the backend here.")
    manifest = path.read_text(encoding="utf-8")

    assert f"'{P}'" in manifest
    assert re.findall(r"\{ id: '(\w+)'", manifest) == workshop_packages.feature_ids(P)
    requires = {
        feature["id"]: feature["requires"]
        for feature in workshop_packages.HOW_EVAN_WRITES["features"]
        if "requires" in feature
    }
    assert requires == {
        feature: found.replace("'", "").split(", ")
        for feature, found in re.findall(
            r"\{ id: '(\w+)', requires: \[([^\]]+)\]", manifest
        )
    }


def test_api_workshop_proposals_anonymous():
    """Proposals are for signed-in writers only."""
    assert APIClient().get(PROPOSALS).status_code == 401
    assert APIClient().post(PROPOSALS, {}, format="json").status_code == 401


def test_mcp_get_workshop():
    """An agent reads the setup: what is on, what waits, and how to interview."""
    client, user = login()
    client.put(
        PROFILE,
        {
            "settings": {"packages": {P: {"features": {"charts": False}}}},
            "summary": "Turned Charts off",
        },
        format="json",
    )
    client.patch(PROFILE, {"about": "I write weekly essays."}, format="json")

    setup, is_error = agent_of(user)("get_workshop")

    assert not is_error
    assert setup["how_i_write"] == "I write weekly essays."
    features = {f["id"]: f["on"] for f in setup["packages"][0]["features"]}
    # The logo bank needs the charts
    assert features == {
        "pull": True,
        "shelf": True,
        "charts": False,
        "logos": False,
        "style": True,
        "agent": True,
        "check": True,
        "publish": True,
    }
    assert setup["recent_changes"][0]["summary"] == "Turned Charts off"
    assert "interview" in setup["guide"]


def test_mcp_propose_changes_nothing_until_kept():
    """An agent can only propose. The writer keeps: it lands in their history."""
    client, user = login()
    tool = agent_of(user)

    answer, is_error = tool(
        "propose_workshop_change",
        {
            "summary": "Turn charts off",
            "reason": "You said you never chart.",
            "switches": [CHARTS_OFF],
            "about": "I write essays without charts.",
        },
    )

    assert not is_error
    assert not models.WorkshopProfile.objects.filter(user=user).exists()
    assert not models.WorkshopChange.objects.exists()

    [proposal] = client.get(PROPOSALS).json()
    assert proposal["id"] == answer["id"]
    assert proposal["reason"] == "You said you never chart."
    assert proposal["settings"] == {
        "schema": 1,
        "packages": {P: {"features": {"charts": False}}},
    }

    response = client.post(f"{PROPOSALS}{proposal['id']}/keep/")

    assert response.status_code == 200
    assert response.json()["settings"] == proposal["settings"]
    assert response.json()["about"] == "I write essays without charts."
    change = models.WorkshopChange.objects.get(user=user)
    assert (change.summary, change.source) == ("Turn charts off", "agent")
    assert client.get(PROPOSALS).json() == []
    # Kept twice: it is not waiting anymore
    assert client.post(f"{PROPOSALS}{proposal['id']}/keep/").status_code == 404


def test_api_workshop_proposals_keep_applies_to_the_settings_of_now():
    """A proposal kept late only sets its own switches."""
    client, user = login()
    workshop.propose(user, "Turn charts off", [CHARTS_OFF])
    client.put(
        PROFILE,
        {"settings": {"packages": {P: {"features": {"check": False}}}}},
        format="json",
    )
    [proposal] = client.get(PROPOSALS).json()

    response = client.post(f"{PROPOSALS}{proposal['id']}/keep/")

    assert response.json()["settings"]["packages"] == {
        P: {"features": {"check": False, "charts": False}}
    }


def test_api_workshop_proposals_drop():
    """A dropped proposal changes nothing and stops waiting."""
    client, user = login()
    workshop.propose(user, "Turn charts off", [CHARTS_OFF])
    [proposal] = client.get(PROPOSALS).json()

    assert client.post(f"{PROPOSALS}{proposal['id']}/drop/").status_code == 204

    assert client.get(PROPOSALS).json() == []
    assert not models.WorkshopChange.objects.exists()


def test_api_workshop_proposals_private():
    """A writer neither sees nor answers the proposals of another one."""
    _client, user = login()
    proposal = workshop.propose(user, "Turn charts off", [CHARTS_OFF])
    other, _other_user = login()

    assert other.get(PROPOSALS).json() == []
    assert other.post(f"{PROPOSALS}{proposal.pk}/keep/").status_code == 404
    assert other.post(f"{PROPOSALS}{proposal.pk}/drop/").status_code == 404


def test_api_workshop_proposals_create_from_the_editor():
    """The interview of the editor notes its proposals through the API."""
    client, _user = login()

    response = client.post(
        PROPOSALS,
        {"summary": "Whole package off", "switches": [{"package": P, "on": False}]},
        format="json",
    )

    assert response.status_code == 201
    assert response.json()["settings"]["packages"] == {P: {"enabled": False}}

    response = client.post(
        PROPOSALS,
        {"summary": "Nope", "switches": [{"package": "x", "on": False}]},
        format="json",
    )
    assert response.status_code == 400


@pytest.mark.parametrize(
    "arguments,message",
    [
        ({"switches": [CHARTS_OFF]}, "'summary' is required"),
        ({"summary": "Nothing"}, "needs switches, recipes"),
        ({"summary": "s", "switches": "all"}, "must be a list"),
        ({"summary": "s", "switches": [{"package": P, "on": "no"}]}, "true or false"),
        (
            {"summary": "s", "switches": [{"package": "x", "on": True}]},
            "no package 'x'",
        ),
        (
            {"summary": "s", "switches": [{"package": P, "feature": "y", "on": True}]},
            "no feature 'y'",
        ),
    ],
)
def test_mcp_propose_invalid(arguments, message):
    """An agent is told what is wrong with a proposal."""
    _client, user = login()

    answer, is_error = agent_of(user)("propose_workshop_change", arguments)

    assert is_error
    assert message in answer
    assert not models.WorkshopProposal.objects.exists()


def test_mcp_propose_is_capped(monkeypatch):
    """An agent cannot flood a writer with proposals."""
    monkeypatch.setattr(models.WorkshopProposal, "MAX_PENDING", 2)
    _client, user = login()
    tool = agent_of(user)
    arguments = {"summary": "Turn charts off", "switches": [CHARTS_OFF]}

    assert not tool("propose_workshop_change", arguments)[1]
    assert not tool("propose_workshop_change", arguments)[1]
    answer, is_error = tool("propose_workshop_change", arguments)

    assert is_error
    assert "let them answer first" in answer


def test_api_workshop_profile_about():
    """The "how I write" text is the writer's to edit, apart from the switches."""
    client, _user = login()

    response = client.patch(PROFILE, {"about": "Short posts."}, format="json")

    assert response.status_code == 200
    assert response.json() == {
        "settings": {},
        "about": "Short posts.",
        "updated_at": response.json()["updated_at"],
    }
    assert not models.WorkshopChange.objects.exists()
    assert (
        client.patch(PROFILE, {"about": "x" * 20_001}, format="json").status_code == 400
    )


def test_services_workshop_with_switches():
    """Switches turned back on leave no trace in the file."""
    off = workshop.with_switches(
        {}, [CHARTS_OFF, {"package": P, "feature": None, "on": False}]
    )
    assert off == {
        "schema": 1,
        "packages": {P: {"enabled": False, "features": {"charts": False}}},
    }

    on = workshop.with_switches(
        off,
        [
            {"package": P, "feature": "charts", "on": True},
            {"package": P, "feature": None, "on": True},
        ],
    )
    assert on == {"schema": 1, "packages": {}}


RECIPE = {
    "id": "counter",
    "name": "Counter-argument",
    "description": "The strongest objection to this paragraph",
    "kind": "ask",
    "input": "paragraph",
    "source": None,
    "prompt": "Give the strongest counter-argument to this paragraph.",
    "output": "text",
}


def test_mcp_propose_a_recipe():
    """An agent proposes a new command. Kept, it is in the settings."""
    client, user = login()
    tool = agent_of(user)

    _answer, is_error = tool(
        "propose_workshop_change",
        {
            "summary": "Add a counter-argument command",
            "recipes": [{"action": "add", "recipe": {**RECIPE, "code": "alert(1)"}}],
        },
    )

    assert not is_error
    [proposal] = client.get(PROPOSALS).json()
    # Only what a recipe is made of is kept
    assert proposal["recipes"] == [{"action": "add", "recipe": RECIPE}]
    assert proposal["settings"] == {"schema": 1, "packages": {}, "recipes": [RECIPE]}

    client.post(f"{PROPOSALS}{proposal['id']}/keep/")

    setup, _is_error = tool("get_workshop")
    assert setup["recipes"] == [RECIPE]
    assert "slash menu" in setup["recipe_format"]


def test_api_workshop_proposals_recipe_replace_and_remove():
    """A recipe is replaced by id, and removed by id."""
    client, user = login()
    workshop.propose(user, "Add", [], recipes=[{"action": "add", "recipe": RECIPE}])
    client.post(f"{PROPOSALS}{client.get(PROPOSALS).json()[0]['id']}/keep/")

    renamed = {**RECIPE, "name": "Objection"}
    workshop.propose(user, "Rename", [], recipes=[{"action": "add", "recipe": renamed}])
    response = client.post(f"{PROPOSALS}{client.get(PROPOSALS).json()[0]['id']}/keep/")
    assert response.json()["settings"]["recipes"] == [renamed]

    workshop.propose(
        user, "Remove", [], recipes=[{"action": "remove", "id": "counter"}]
    )
    response = client.post(f"{PROPOSALS}{client.get(PROPOSALS).json()[0]['id']}/keep/")
    assert "recipes" not in response.json()["settings"]

    # Each step can be undone like any change
    assert models.WorkshopChange.objects.filter(user=user).count() == 3


@pytest.mark.parametrize(
    "change,message",
    [
        ("add", "A recipe change is"),
        ({"action": "run"}, "A recipe change is"),
        ({"action": "add", "recipe": "x"}, "must be an object"),
        ({"action": "add", "recipe": {**RECIPE, "id": "Has Space"}}, "lowercase slug"),
        ({"action": "add", "recipe": {**RECIPE, "name": ""}}, "needs a name"),
        (
            {"action": "add", "recipe": {**RECIPE, "prompt": "x" * 8001}},
            "needs a prompt",
        ),
        ({"action": "add", "recipe": {**RECIPE, "kind": "code"}}, "kind of a recipe"),
        (
            {"action": "add", "recipe": {**RECIPE, "output": "html"}},
            "output of a recipe",
        ),
        (
            {"action": "add", "recipe": {**RECIPE, "source": {"kind": "web"}}},
            "source of a recipe",
        ),
    ],
)
def test_mcp_propose_invalid_recipe(change, message):
    """An agent is told what is wrong with a recipe."""
    _client, user = login()

    answer, is_error = agent_of(user)(
        "propose_workshop_change", {"summary": "s", "recipes": [change]}
    )

    assert is_error
    assert message in answer


def test_api_workshop_profile_checks_recipes():
    """Recipes saved from the workshop are checked like proposed ones."""
    client, _user = login()

    response = client.put(
        PROFILE,
        {
            "settings": {"recipes": [{**RECIPE, "extra": 1}]},
            "summary": "Added a recipe",
        },
        format="json",
    )
    assert response.status_code == 200
    assert response.json()["settings"]["recipes"] == [RECIPE]

    for recipes in ([RECIPE, RECIPE], [{**RECIPE, "kind": "code"}], "all"):
        response = client.put(
            PROFILE, {"settings": {"recipes": recipes}}, format="json"
        )
        assert response.status_code == 400
