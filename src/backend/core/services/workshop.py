"""
The workshop: changing a writer's settings with a history that can be undone.

Settings are a tree of objects whose leaves are the values a writer, their
agent or a package set. The backend does not know what they mean: undo works
on the tree itself.
"""

from django.db import transaction

from core import models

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


def _remove(tree, path, keep):
    """Remove a leaf, and the objects left empty that `keep` does not have."""
    parents = [tree]
    for key in path[:-1]:
        parents.append(parents[-1][key])
    del parents[-1][path[-1]]
    for depth in range(len(path) - 1, 0, -1):
        if parents[depth] or isinstance(_get(keep, path[:depth]), dict):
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
