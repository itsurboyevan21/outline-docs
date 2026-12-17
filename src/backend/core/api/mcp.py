"""
MCP endpoint: the writer's own agent reaches their shelf, logo bank, style
pack, outlines and chart requests.

It speaks the stateless form of MCP's streamable HTTP transport: one JSON-RPC
message per POST, answered as JSON. The agent authenticates with an agent
token of the writer, as a bearer token or as the last segment of the URL for
clients that can only be given a URL.
"""

import json
import logging

from django.core.exceptions import ValidationError
from django.http import HttpResponse, JsonResponse
from django.utils import timezone
from django.utils.decorators import method_decorator
from django.views import View
from django.views.decorators.csrf import csrf_exempt

from core import models, workshop_packages
from core.services import workshop

from . import kit_serializers

logger = logging.getLogger(__name__)

PROTOCOL_VERSION = "2025-06-18"
MAX_BODY_BYTES = 4 * 1024 * 1024
DEFAULT_ROWS = 200
MAX_ROWS = 2000

SVG_RULES = (
    "Send the chart as one standalone <svg> element with width, height and "
    "viewBox. Follow the writer's chart skill (get_style_pack) for its look. "
    'For a logo of the bank write <image href="logo:NAME" .../>: the editor '
    "embeds the image itself. No <script>, no external images."
)


class ToolError(Exception):
    """An error the agent can read and act on."""


def _str(args, name, required=False, max_length=200_000):
    value = args.get(name)
    if value is None or value == "":
        if required:
            raise ToolError(f"'{name}' is required.")
        return ""
    if not isinstance(value, str):
        raise ToolError(f"'{name}' must be a string.")
    if len(value) > max_length:
        raise ToolError(f"'{name}' is too long.")
    return value


def _get(queryset, pk, what):
    try:
        found = queryset.filter(pk=pk).first()
    except ValueError, TypeError, ValidationError:
        found = None
    if found is None:
        raise ToolError(f"No {what} with id '{pk}'.")
    return found


def _source_summary(source):
    return {
        "id": str(source.id),
        "name": source.name,
        "kind": source.kind,
        "description": source.description,
        "source": source.source,
        "document_id": str(source.document_id) if source.document_id else None,
        "columns": source.columns,
        "row_count": len(source.rows),
    }


def _chart_request(chart):
    return {
        "id": str(chart.id),
        "document_id": str(chart.document_id) if chart.document_id else None,
        "passage": chart.passage,
        "note": chart.note,
        "outline_point": chart.outline_item_text,
        "source_id": str(chart.shelf_source_id) if chart.shelf_source_id else None,
        "data": chart.data,
        "created_at": chart.created_at.isoformat(),
    }


def list_sources(user, args):
    """List the datasets and research documents."""
    sources = models.ShelfSource.objects.filter(user=user)
    document_id = _str(args, "document_id")
    if document_id:
        sources = sources.filter(
            document_id=_get(models.Document.objects, document_id, "document").id
        ) | sources.filter(document__isnull=True)
    return [_source_summary(source) for source in sources[:500]]


def get_source(user, args):
    """Read one dataset or research document."""
    source = _get(
        models.ShelfSource.objects.filter(user=user),
        _str(args, "id", required=True),
        "source",
    )
    max_rows = args.get("max_rows", DEFAULT_ROWS)
    if not isinstance(max_rows, int) or isinstance(max_rows, bool) or max_rows < 1:
        raise ToolError("'max_rows' must be a positive integer.")
    max_rows = min(max_rows, MAX_ROWS)
    return {
        **_source_summary(source),
        "rows": source.rows[:max_rows],
        "truncated": len(source.rows) > max_rows,
        "text": source.text[:200_000],
    }


def list_logos(user, _args):
    """List the logos of the bank."""
    return [
        {
            "name": logo.name,
            "aliases": logo.aliases,
            "variants": [
                variant for variant in ("light", "dark") if getattr(logo, variant)
            ],
            "href": f"logo:{logo.name}",
        }
        for logo in models.Logo.objects.filter(user=user)
    ]


def find_logo(user, name):
    """The logo with this name or alias, whatever the case."""
    wanted = name.strip().lower()
    for logo in models.Logo.objects.filter(user=user):
        names = [
            logo.name,
            *[alias for alias in logo.aliases if isinstance(alias, str)],
        ]
        if wanted in [known.strip().lower() for known in names]:
            return logo
    return None


def get_logo(user, args):
    """Get one logo as a data URL."""
    name = _str(args, "name", required=True, max_length=100)
    logo = find_logo(user, name)
    if logo is None:
        raise ToolError(
            f"No logo named '{name}' in the bank. Do not invent one: draw the "
            "chart without it and tell the writer it is missing."
        )
    variant = _str(args, "variant") or "light"
    if variant not in ("light", "dark"):
        raise ToolError("'variant' must be 'light' or 'dark'.")
    return {
        "name": logo.name,
        "href": f"logo:{logo.name}",
        "data_url": getattr(logo, variant) or logo.light or logo.dark,
    }


def get_style_pack(user, _args):
    """Get the active style pack."""
    pack = (
        models.StylePack.objects.filter(user=user, is_active=True).first()
        or models.StylePack.objects.filter(user=user).first()
    )
    if pack is None:
        raise ToolError("The writer has no style pack yet.")
    return {
        "name": pack.name,
        "chart_skill": pack.skill,
        "post_template": pack.post_template,
    }


def list_outlines(user, _args):
    """List the posts that have a hidden outline."""
    return [
        {
            "document_id": str(outline.document_id),
            "title": outline.document.title,
            "points": len(outline.items),
            "used": len(outline.used_item_ids),
        }
        for outline in models.DocumentOutline.objects.filter(user=user).select_related(
            "document"
        )[:200]
    ]


def get_outline(user, args):
    """Read the hidden outline of a post."""
    outline = models.DocumentOutline.objects.filter(
        user=user,
        document_id=_get(
            models.Document.objects,
            _str(args, "document_id", required=True),
            "document",
        ).id,
    ).first()
    if outline is None:
        raise ToolError("The writer has no outline on this document.")
    used = set(outline.used_item_ids)
    return [
        {
            "id": item.get("id"),
            "kind": item.get("kind"),
            "section": item.get("context", ""),
            "text": item.get("text", ""),
            "used": item.get("id") in used,
        }
        for item in outline.items
    ]


def list_chart_requests(user, _args):
    """List the charts the writer is waiting for."""
    charts = models.Chart.objects.filter(
        user=user, status=models.Chart.Status.PENDING, route=models.Chart.Route.AGENT
    )
    return {
        "requests": [_chart_request(chart) for chart in charts[:50]],
        "how_to_answer": f"Call submit_chart with request_id. {SVG_RULES}",
    }


def submit_chart(user, args):
    """Answer a chart request, or add a chart to the library."""
    svg = _str(
        args, "svg", required=True, max_length=kit_serializers.CHART_MAX_SVG_BYTES
    )
    lowered = svg.lower()
    if "<svg" not in lowered or "</svg>" not in lowered:
        raise ToolError(f"'svg' must hold an <svg> element. {SVG_RULES}")
    if "<script" in lowered:
        raise ToolError("Scripts are not allowed in a chart.")

    request_id = _str(args, "request_id")
    if request_id:
        chart = _get(
            models.Chart.objects.filter(user=user), request_id, "chart request"
        )
    else:
        chart = models.Chart(user=user, route=models.Chart.Route.AGENT)
        document_id = _str(args, "document_id")
        if document_id:
            document = _get(models.Document.objects, document_id, "document")
            if not document.get_abilities(user).get("update"):
                raise ToolError("The writer cannot edit this document.")
            chart.document = document
        source_id = _str(args, "source_id")
        if source_id:
            chart.shelf_source = _get(
                models.ShelfSource.objects.filter(user=user), source_id, "source"
            )
        data = args.get("data")
        if data is not None:
            if not isinstance(data, dict):
                raise ToolError("'data' must be an object.")
            chart.data = data

    chart.svg = svg
    chart.title = _str(args, "title", max_length=255) or chart.title
    chart.status = models.Chart.Status.DONE
    chart.error = ""
    # The editor renders the new drawing when it is next open on the post
    chart.image_url = ""
    chart.save()
    return {
        "id": str(chart.id),
        "status": chart.status,
        "note": "Saved. It is placed in the draft when the writer has the post open.",
    }


def fail_chart_request(user, args):
    """Tell the writer why a chart could not be drawn."""
    chart = _get(
        models.Chart.objects.filter(user=user),
        _str(args, "request_id", required=True),
        "chart request",
    )
    chart.status = models.Chart.Status.FAILED
    chart.error = _str(args, "reason", required=True, max_length=2000)
    chart.save()
    return {"id": str(chart.id), "status": chart.status}


INTERVIEW_GUIDE = (
    "To fit the editor to the writer, interview them first, one question at a "
    "time: what they write and where it is published, where their facts come "
    "from, how they plan a piece, what their first hour of writing looks "
    "like, what they copy and paste most, what breaks their focus. Then "
    "write a half-page 'how I write' text in their voice and propose it with "
    "propose_workshop_change (about). Then propose the changes that follow "
    "from it, one proposal per idea, each with the reason in one or two "
    "plain sentences. You can only propose: the writer tries and keeps each "
    "change in the Workshop of the editor. Only switch off what they told "
    "you they do not use. When they repeat a task by hand that a tool does "
    "not cover, propose a recipe for it (see recipe_format)."
)


def get_workshop(user, _args):
    """How the editor is set up for the writer, and what can be changed."""
    profile = models.WorkshopProfile.objects.filter(user=user).first()
    settings = profile.settings if profile else {}
    return {
        "how_i_write": profile.about if profile else "",
        "packages": [
            {
                "id": package["id"],
                "name": package["name"],
                "description": package["description"],
                "on": (settings.get("packages") or {})
                .get(package["id"], {})
                .get("enabled")
                is not False,
                "features": [
                    {
                        **feature,
                        "on": workshop.is_on(settings, package["id"], feature["id"]),
                    }
                    for feature in package["features"]
                ],
            }
            for package in workshop_packages.PACKAGES.values()
        ],
        "recipes": settings.get("recipes") or [],
        "recipe_format": workshop.RECIPE_FORMAT,
        "waiting_proposals": [
            {"id": str(proposal.pk), "summary": proposal.summary}
            for proposal in models.WorkshopProposal.objects.filter(
                user=user, status=models.WorkshopProposal.Status.PENDING
            )
        ],
        "recent_changes": [
            {
                "number": change.number,
                "summary": change.summary,
                "kind": change.kind,
                "source": change.source,
            }
            for change in models.WorkshopChange.objects.filter(user=user)[:10]
        ],
        "guide": INTERVIEW_GUIDE,
    }


def propose_workshop_change(user, args):
    """Suggest a change to the writer's setup. It waits for the writer."""
    about = args.get("about")
    if about is not None:
        about = _str(args, "about", max_length=20_000)
    try:
        proposal = workshop.propose(
            user,
            _str(args, "summary", required=True, max_length=300),
            args.get("switches") or [],
            reason=_str(args, "reason", max_length=2000),
            about=about,
            recipes=args.get("recipes") or [],
        )
    except workshop.InvalidProposal as error:
        raise ToolError(str(error)) from error
    return {
        "id": str(proposal.pk),
        "status": "waiting for the writer",
        "next": "Tell the writer to open the Workshop of the editor, where "
        "they can try, keep or drop this proposal.",
    }


def _tool(handler, description, properties=None, required=None):
    return {
        "handler": handler,
        "definition": {
            "name": handler.__name__,
            "description": description,
            "inputSchema": {
                "type": "object",
                "properties": properties or {},
                "required": required or [],
            },
        },
    }


STRING = {"type": "string"}

TOOLS = {
    tool["definition"]["name"]: tool
    for tool in [
        _tool(
            list_sources,
            "List the writer's datasets and research documents. With "
            "document_id: those of that post plus the permanent library.",
            {"document_id": STRING},
        ),
        _tool(
            get_source,
            "Read a dataset (columns and rows) or a research document (text).",
            {"id": STRING, "max_rows": {"type": "integer"}},
            ["id"],
        ),
        _tool(list_logos, "List the logos of the writer's logo bank."),
        _tool(
            get_logo,
            "Get a logo of the bank by name or alias. Never invent a logo "
            "that is not in the bank.",
            {"name": STRING, "variant": {"type": "string", "enum": ["light", "dark"]}},
            ["name"],
        ),
        _tool(
            get_style_pack,
            "Get the writer's chart skill and post template. Read it before "
            "drawing a chart for them.",
        ),
        _tool(list_outlines, "List the posts that have a hidden outline."),
        _tool(
            get_outline,
            "Read the points of the hidden outline of a post.",
            {"document_id": STRING},
            ["document_id"],
        ),
        _tool(
            list_chart_requests,
            "List the charts the writer asked for from the editor and is waiting for.",
        ),
        _tool(
            submit_chart,
            f"Answer a chart request (request_id) or add a chart to the "
            f"writer's chart library. {SVG_RULES}",
            {
                "svg": STRING,
                "title": STRING,
                "request_id": STRING,
                "document_id": STRING,
                "source_id": STRING,
                "data": {"type": "object"},
            },
            ["svg"],
        ),
        _tool(
            fail_chart_request,
            "Report that a requested chart cannot be drawn, and why.",
            {"request_id": STRING, "reason": STRING},
            ["request_id", "reason"],
        ),
        _tool(
            get_workshop,
            "Read how the editor is set up for the writer: their 'how I write' "
            "text, the packages and which of their features are on, the "
            "proposals waiting for them and their latest changes. Read it "
            "before interviewing the writer or proposing a change.",
        ),
        _tool(
            propose_workshop_change,
            "Propose a change to the writer's setup: features to turn on or "
            "off, recipes to add or remove (new commands of the slash menu, "
            "see recipe_format in get_workshop), and/or a new 'how I write' "
            "text (about). Nothing changes until the writer keeps the "
            "proposal in the editor.",
            {
                "summary": STRING,
                "reason": STRING,
                "about": STRING,
                "recipes": {
                    "type": "array",
                    "items": {
                        "type": "object",
                        "properties": {
                            "action": {"type": "string", "enum": ["add", "remove"]},
                            "recipe": {"type": "object"},
                            "id": STRING,
                        },
                    },
                },
                "switches": {
                    "type": "array",
                    "items": {
                        "type": "object",
                        "properties": {
                            "package": STRING,
                            "feature": {
                                "type": ["string", "null"],
                                "description": "Leave out or null for the "
                                "whole package.",
                            },
                            "on": {"type": "boolean"},
                        },
                        "required": ["package", "on"],
                    },
                },
            },
            ["summary"],
        ),
    ]
}


def rpc_error(message_id, code, message):
    """A JSON-RPC error."""
    return {
        "jsonrpc": "2.0",
        "id": message_id,
        "error": {"code": code, "message": message},
    }


@method_decorator(csrf_exempt, name="dispatch")
class MCPView(View):
    """The MCP endpoint of the writing kit."""

    http_method_names = ["post", "get", "delete", "options"]

    def authenticate(self, request, url_key):
        """The user of the agent token, or None."""
        key = url_key
        header = request.headers.get("Authorization", "")
        if header.lower().startswith("bearer "):
            key = header[7:].strip()
        if not key:
            return None
        token = (
            models.AgentToken.objects.filter(key_hash=models.AgentToken.hash_key(key))
            .select_related("user")
            .first()
        )
        if token is None or not token.user.is_active:
            return None
        models.AgentToken.objects.filter(pk=token.pk).update(
            last_used_at=timezone.now()
        )
        return token.user

    def get(self, request, *args, **kwargs):
        """No server-initiated stream."""
        return HttpResponse(status=405)

    def delete(self, request, *args, **kwargs):
        """No session to end."""
        return HttpResponse(status=405)

    def post(self, request, key=""):
        """Handle one JSON-RPC message."""
        user = self.authenticate(request, key)
        if user is None:
            response = JsonResponse(
                {"error": "Invalid or missing agent token."}, status=401
            )
            response["WWW-Authenticate"] = "Bearer"
            return response
        if len(request.body) > MAX_BODY_BYTES:
            return JsonResponse(
                rpc_error(None, -32600, "Request too large."), status=413
            )
        try:
            message = json.loads(request.body)
        except ValueError:
            return JsonResponse(rpc_error(None, -32700, "Parse error."), status=400)
        if not isinstance(message, dict) or not isinstance(message.get("method"), str):
            return JsonResponse(rpc_error(None, -32600, "Invalid request."), status=400)

        if "id" not in message:
            # A notification: nothing to answer
            return HttpResponse(status=202)
        return JsonResponse(self.handle(user, message))

    def handle(self, user, message):
        """Answer a JSON-RPC request."""
        message_id = message["id"]
        method = message["method"]
        params = message.get("params")
        if not isinstance(params, dict):
            params = {}

        if method == "initialize":
            result = {
                "protocolVersion": PROTOCOL_VERSION,
                "capabilities": {"tools": {}},
                "serverInfo": {"name": "docs-writing-kit", "version": "1.0.0"},
                "instructions": (
                    "The writer's research shelf, logo bank, chart skill, hidden "
                    "outlines and chart requests. Everything here is private to "
                    "the writer."
                ),
            }
        elif method == "ping":
            result = {}
        elif method == "tools/list":
            result = {"tools": [tool["definition"] for tool in TOOLS.values()]}
        elif method == "tools/call":
            tool = TOOLS.get(params.get("name"))
            if tool is None:
                return rpc_error(message_id, -32602, "Unknown tool.")
            arguments = params.get("arguments")
            if not isinstance(arguments, dict):
                arguments = {}
            try:
                payload, is_error = tool["handler"](user, arguments), False
            except ToolError as error:
                payload, is_error = str(error), True
            except Exception:  # pylint: disable=broad-except
                logger.exception("MCP tool %s failed", params.get("name"))
                payload, is_error = "The tool failed.", True
            result = {
                "content": [
                    {
                        "type": "text",
                        "text": payload
                        if isinstance(payload, str)
                        else json.dumps(payload, ensure_ascii=False),
                    }
                ],
                "isError": is_error,
            }
        else:
            return rpc_error(message_id, -32601, "Method not found.")

        return {"jsonrpc": "2.0", "id": message_id, "result": result}
