"""
The workshop: changing a writer's settings with a history that can be undone.

Settings are a tree of objects whose leaves are the values a writer, their
agent or a package set. The backend does not know what they mean: undo works
on the tree itself.
"""

import re

from django.db import transaction

from core import models, workshop_packages

MISSING = object()

# The version of the format of the file is not something a change sets
FORMAT_PATH = ("schema",)


class NothingToUndo(Exception):
    """Every value the change set has been changed again since."""


def _leaves(tree, path=()):
    """The leaves of a settings tree, by path. Lists and empty objects are leaves."""
    if isinstance(tree, dict) and tree:
        for key, value in tree.items():
            yield from _leaves(value, (*path, key))
    elif path:
        yield path, tree


def diff(before, after):
    """What a change did: for each path it touched, its value before and after."""
    old, new = dict(_leaves(before)), dict(_leaves(after))
    return {
        path: (old.get(path, MISSING), new.get(path, MISSING))
        for path in old.keys() | new.keys()
        if path != FORMAT_PATH and old.get(path, MISSING) != new.get(path, MISSING)
    }


def _get(tree, path):
    for key in path:
        if not isinstance(tree, dict) or key not in tree:
            return MISSING
        tree = tree[key]
    return tree


def _put(tree, path, value):
    for key in path[:-1]:
        if not isinstance(tree.get(key), dict):
            tree[key] = {}
        tree = tree[key]
    tree[path[-1]] = value


def _remove(tree, path, kept):
    """Remove a leaf, and the objects left empty that `kept` does not have."""
    parents = [tree]
    for key in path[:-1]:
        parents.append(parents[-1][key])
    del parents[-1][path[-1]]
    for depth in range(len(path) - 1, 0, -1):
        if parents[depth] or isinstance(_get(kept, path[:depth]), dict):
            break
        del parents[depth - 1][path[depth - 1]]


def without(current, before, after):
    """
    The current settings without what one change did. Only the values still
    as that change left them are put back: what was changed again since is
    more recent, and stays.
    """
    result = _copy(current)
    undone = 0
    for path, (old, new) in sorted(diff(before, after).items()):
        if _get(result, path) != new:
            continue
        # A leaf may stand where the change had an object, and the reverse
        if old is MISSING:
            _remove(result, path, before)
        else:
            _put(result, path, _copy(old))
        undone += 1
    if not undone:
        raise NothingToUndo()
    return result


def _copy(tree):
    if isinstance(tree, dict):
        return {key: _copy(value) for key, value in tree.items()}
    if isinstance(tree, list):
        return [_copy(value) for value in tree]
    return tree


@transaction.atomic
def apply(  # noqa: PLR0913
    user,
    settings,
    summary,
    *,
    source=models.WorkshopChange.Source.WRITER,
    kind=models.WorkshopChange.Kind.CHANGE,
    target_number=None,
):  # pylint: disable=too-many-arguments
    """
    Replace the settings of a writer and note the change in their history.
    Settings that change nothing leave no entry.
    """
    profile, _created = (
        models.WorkshopProfile.objects.select_for_update().get_or_create(user=user)
    )
    before = profile.settings
    if before == settings:
        return profile, None

    last = (
        models.WorkshopChange.objects.filter(user=user)
        .order_by("-number")
        .values_list("number", flat=True)
        .first()
    )
    change = models.WorkshopChange.objects.create(
        user=user,
        number=(last or 0) + 1,
        summary=summary[:300],
        source=source,
        kind=kind,
        target_number=target_number,
        before=before,
        after=settings,
    )
    profile.settings = settings
    profile.save()

    models.WorkshopChange.objects.filter(
        user=user, number__lte=change.number - models.WorkshopChange.MAX_PER_USER
    ).delete()
    return profile, change


def undo(change):
    """Take one change back out of the current settings of its writer."""
    profile = models.WorkshopProfile.objects.filter(user=change.user).first()
    current = profile.settings if profile else {}
    return apply(
        change.user,
        without(current, change.before, change.after),
        change.summary,
        kind=models.WorkshopChange.Kind.UNDO,
        target_number=change.number,
    )


def restore(change):
    """Put the settings of a writer back as they were right after a change."""
    return apply(
        change.user,
        _copy(change.after),
        change.summary,
        kind=models.WorkshopChange.Kind.RESTORE,
        target_number=change.number,
    )


class InvalidProposal(Exception):
    """A proposal that cannot be made, with a sentence saying why."""


def clean_switches(switches):
    """Check the switches of a proposal against the packages that exist."""
    if not isinstance(switches, list) or len(switches) > 50:
        raise InvalidProposal("'switches' must be a list of at most 50 switches.")
    cleaned = []
    for switch in switches:
        if not isinstance(switch, dict) or not isinstance(switch.get("on"), bool):
            raise InvalidProposal(
                "A switch is {package, feature, on}, with on true or false."
            )
        package, feature = switch.get("package"), switch.get("feature")
        if package not in workshop_packages.PACKAGES:
            raise InvalidProposal(f"There is no package '{package}'.")
        if feature is not None and feature not in workshop_packages.feature_ids(
            package
        ):
            raise InvalidProposal(
                f"The package '{package}' has no feature '{feature}'."
            )
        cleaned.append({"package": package, "feature": feature, "on": switch["on"]})
    return cleaned


RECIPE_ID = re.compile(r"^[a-z0-9][a-z0-9-]{0,39}$")
RECIPE_CHOICES = {
    "kind": ("ask", "template"),
    "input": ("none", "paragraph"),
    "output": ("text", "list", "table"),
}
MAX_RECIPES = 50

RECIPE_FORMAT = (
    "A recipe is a new command of the slash menu, made without code: "
    '{"id": "lowercase-slug", "name": "shown in the menu", "description": '
    '"one line", "kind": "ask" (your instruction goes to the model of the writer'
    ') or "template" (the text is inserted as is), "input": "paragraph" '
    '(the paragraph at the cursor is given to the model) or "none", "source": '
    '{"kind": "shelf"} to also give the datasets and research of the post, or '
    'null, "prompt": "the instruction, or the Markdown of the template", '
    '"output": "text", "list" or "table"}.'
)


def clean_recipe(recipe):
    """Check a recipe, and keep only what a recipe is made of."""
    if not isinstance(recipe, dict):
        raise InvalidProposal(f"A recipe must be an object. {RECIPE_FORMAT}")
    recipe_id, name, prompt = (recipe.get(key) for key in ("id", "name", "prompt"))
    if not isinstance(recipe_id, str) or not RECIPE_ID.match(recipe_id):
        raise InvalidProposal(
            "The id of a recipe is a lowercase slug of at most 40 characters."
        )
    if not isinstance(name, str) or not name.strip() or len(name) > 60:
        raise InvalidProposal("A recipe needs a name of at most 60 characters.")
    if not isinstance(prompt, str) or not prompt.strip() or len(prompt) > 8000:
        raise InvalidProposal("A recipe needs a prompt of at most 8000 characters.")
    description = recipe.get("description") or ""
    if not isinstance(description, str) or len(description) > 200:
        raise InvalidProposal("The description of a recipe is at most 200 characters.")
    cleaned = {
        "id": recipe_id,
        "name": name.strip(),
        "description": description.strip(),
        "prompt": prompt,
    }
    defaults = {"kind": "ask", "input": "paragraph", "output": "text"}
    for key, choices in RECIPE_CHOICES.items():
        value = recipe.get(key, defaults[key])
        if value not in choices:
            raise InvalidProposal(
                f"The {key} of a recipe is one of: {', '.join(choices)}."
            )
        cleaned[key] = value
    source = recipe.get("source")
    if source not in (None, {"kind": "shelf"}):
        raise InvalidProposal('The source of a recipe is {"kind": "shelf"} or nothing.')
    cleaned["source"] = source
    return cleaned


def clean_recipes(recipes):
    """Check the recipes of a settings file."""
    if not isinstance(recipes, list) or len(recipes) > MAX_RECIPES:
        raise InvalidProposal(f"There can be at most {MAX_RECIPES} recipes.")
    cleaned = [clean_recipe(recipe) for recipe in recipes]
    if len({recipe["id"] for recipe in cleaned}) != len(cleaned):
        raise InvalidProposal("Two recipes cannot have the same id.")
    return cleaned


def clean_recipe_changes(changes):
    """Check what a proposal does to the recipes."""
    if not isinstance(changes, list) or len(changes) > 20:
        raise InvalidProposal("'recipes' must be a list of at most 20 changes.")
    cleaned = []
    for change in changes:
        action = change.get("action", "add") if isinstance(change, dict) else None
        if action == "add":
            cleaned.append(
                {"action": "add", "recipe": clean_recipe(change.get("recipe"))}
            )
        elif action == "remove" and isinstance(change.get("id"), str):
            cleaned.append({"action": "remove", "id": change["id"]})
        else:
            raise InvalidProposal(
                'A recipe change is {"action": "add", "recipe": {...}} or '
                '{"action": "remove", "id": "..."}.'
            )
    return cleaned


def with_recipe_changes(settings, changes):
    """The settings with recipes added (or replaced, by id) and removed."""
    result = _copy(settings) if isinstance(settings, dict) else {}
    result.setdefault("schema", 1)
    recipes = [r for r in result.get("recipes") or [] if isinstance(r, dict)]
    for change in changes:
        target = change["recipe"]["id"] if change["action"] == "add" else change["id"]
        recipes = [recipe for recipe in recipes if recipe.get("id") != target]
        if change["action"] == "add":
            recipes.append(_copy(change["recipe"]))
    if recipes:
        result["recipes"] = recipes[:MAX_RECIPES]
    else:
        result.pop("recipes", None)
    return result


def with_proposal(settings, proposal):
    """The settings with everything a proposal changes."""
    return with_recipe_changes(
        with_switches(settings, proposal.switches), proposal.recipes
    )


def with_switches(settings, switches):
    """
    The settings with these switches set. Like the editor, only what differs
    from the defaults (everything on) is kept in the file.
    """
    result = _copy(settings) if isinstance(settings, dict) else {}
    result.setdefault("schema", 1)
    packages = result.get("packages")
    if not isinstance(packages, dict):
        packages = result["packages"] = {}
    for switch in switches:
        state = packages.setdefault(switch["package"], {})
        if switch["feature"] is None:
            if switch["on"]:
                state.pop("enabled", None)
            else:
                state["enabled"] = False
        else:
            features = state.setdefault("features", {})
            if switch["on"]:
                features.pop(switch["feature"], None)
            else:
                features[switch["feature"]] = False
            if not features:
                del state["features"]
        if not state:
            del packages[switch["package"]]
    return result


def current_settings(user):
    """The settings of a writer, empty when they never changed anything."""
    profile = models.WorkshopProfile.objects.filter(user=user).first()
    return profile.settings if profile else {}


def propose(  # noqa: PLR0913
    user, summary, switches, *, reason="", about=None, recipes=()
):  # pylint: disable=too-many-arguments
    """Note a change an agent suggests. It waits for the writer."""
    switches = clean_switches(switches)
    recipes = clean_recipe_changes(list(recipes))
    if not summary.strip():
        raise InvalidProposal("'summary' is required: one sentence on the change.")
    if not switches and not recipes and about is None:
        raise InvalidProposal("A proposal needs switches, recipes or an 'about' text.")
    pending = models.WorkshopProposal.objects.filter(
        user=user, status=models.WorkshopProposal.Status.PENDING
    )
    if pending.count() >= models.WorkshopProposal.MAX_PENDING:
        raise InvalidProposal(
            "The writer already has many proposals waiting: let them answer first."
        )
    return models.WorkshopProposal.objects.create(
        user=user,
        summary=summary.strip()[:300],
        reason=reason,
        switches=switches,
        recipes=recipes,
        about=about,
    )


@transaction.atomic
def keep(proposal):
    """The writer keeps a proposal: it becomes a change of their history."""
    profile, _change = apply(
        proposal.user,
        with_proposal(current_settings(proposal.user), proposal),
        proposal.summary,
        source=models.WorkshopChange.Source.AGENT,
    )
    if proposal.about is not None:
        profile.about = proposal.about
        profile.save()
    proposal.status = models.WorkshopProposal.Status.KEPT
    proposal.save()
    return profile


def is_on(settings, package_id, feature_id):
    """Whether a feature works with these settings, as the editor decides it."""
    package = workshop_packages.PACKAGES.get(package_id)
    feature = (
        next((f for f in package["features"] if f["id"] == feature_id), None)
        if package
        else None
    )
    if not feature:
        return False
    state = (settings.get("packages") or {}).get(package_id) or {}
    return (
        state.get("enabled") is not False
        and (state.get("features") or {}).get(feature_id) is not False
        and all(
            is_on(settings, package_id, required)
            for required in feature.get("requires", [])
        )
    )
