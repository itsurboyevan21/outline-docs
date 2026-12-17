"""
The packages the editor ships with, as the writer's agent reads them.

The frontend holds the same list of features and what each switch does
(`features/docs/doc-workshop/packages/`): a test keeps the two in step.
"""

HOW_EVAN_WRITES = {
    "id": "how-evan-writes",
    "name": "How Evan writes",
    "description": "The writing tools this editor ships with.",
    "features": [
        {
            "id": "pull",
            "name": "Hidden outline and +++",
            "description": "The Outline button, and pulling points of the hidden "
            "outline into the draft with +++ or the slash menu.",
        },
        {
            "id": "shelf",
            "name": "Research shelf",
            "description": "Datasets and research documents of a post, and "
            "their figures in +++.",
        },
        {
            "id": "charts",
            "name": "Charts",
            "description": "The chart hotkey, the chart item of the slash menu "
            "and the chart library.",
        },
        {
            "id": "logos",
            "name": "Logo bank",
            "description": "The logos the charts can draw from.",
            "requires": ["charts"],
        },
        {
            "id": "style",
            "name": "Style pack",
            "description": "The chart skill and the post template.",
        },
        {
            "id": "agent",
            "name": "Agent access",
            "description": "The tab where tokens for the writer's agent are made.",
        },
        {
            "id": "check",
            "name": "Checks",
            "description": "Outline coverage and the sources of the figures "
            "of a draft.",
        },
        {
            "id": "publish",
            "name": "Publishing",
            "description": "The Substack hand-off and the paywall marker.",
        },
    ],
}

PACKAGES = {package["id"]: package for package in [HOW_EVAN_WRITES]}


def feature_ids(package_id):
    """The ids of the features of a package, empty when it is unknown."""
    package = PACKAGES.get(package_id)
    return [feature["id"] for feature in package["features"]] if package else []
