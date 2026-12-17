# Writing kit: charts, data and publishing for blog posts

The writing kit turns the editor into a tool for writing a data-backed blog
post. It sits next to the [hidden outline](./outline.md) and follows the same
rule: nothing shows up while the writer drafts unless they ask for it.

Everything in the kit is private to its user. Nothing is paid by the instance:
charts are drawn by the writer's own LLM key, or by their own agent.

Open it with the **Kit** button of the top bar. Its tabs:

| Tab | What it holds |
| --- | --- |
| Shelf | Datasets and research documents of the post, and the permanent library |
| Charts | Where charts are drawn, and every chart made so far |
| Logos | The logo bank charts draw from |
| Style | The style pack: chart skill and post template |
| Agent | Tokens connecting the writer's own agent (MCP) |
| Check | Outline coverage and the figures of the draft |
| Publish | Hand-off to Substack |

## While writing

- `Ctrl/⌘ + Shift + G`, or `/chart` in the slash menu, asks for the chart of
  the paragraph at the cursor. A placeholder line holds its spot and the
  writer keeps typing. The drawing takes its place when it is ready.
- A line starting with `chart:` is a note to the chart maker
  (`chart: only the last five years, bars not lines`). Right above or under a
  chart made here, the hotkey on that line redoes that chart with the note.
  Anywhere else, it briefs a new chart for the paragraph above.
- `+++` now also reaches the shelf and the chart library: one row of a
  dataset as a sentence with its source, a whole dataset as a table, or a
  chart already made.
- `/paywall` inserts `[paywall]`, the marker of the Substack paywall.
- Footnotes: `[^1]` in the text and, anywhere, a line starting with `[^1]:`.

Typing `$…$` no longer creates an inline formula: two dollar amounts in one
sentence were turned into math. Inline math stays in the slash menu.

## Shelf and library

- Datasets: `.csv`, `.tsv`, `.xlsx`, or a table pasted from a spreadsheet or a
  web page. Read in the browser. Limits: 5,000 rows, 60 columns, 3 MB.
- Research documents: `.md`, `.txt`, `.html`, `.docx` or pasted text.
- "Cite as" is the source shown wherever a figure of that dataset is used.
- A source belongs to one post, or to the library when "Keep in library" is
  on. Library sources are available in every post: these are the legacy
  datasets.
- "Draft an outline" sends the shelf to the writer's LLM key and proposes a
  first outline, to edit before it is saved as the hidden outline.

## Charts

The editor has no chart styling of its own. A chart request is made of:

- the paragraph at the cursor,
- the outline point it argues, when one matches,
- the dataset of the shelf that fits it best (shared words between the
  paragraph and the names, columns and labels of the dataset),
- the names of the logos in the bank,
- the **chart skill** of the active style pack, sent as is,
- the writer's `chart:` note, and the previous drawing for a redo.

The chart maker answers with one standalone SVG. The editor then:

1. removes scripts, event handlers and every outside reference,
2. replaces `<image href="logo:NAME">` by the logo of the bank (logos asked
   for and not found are listed to the writer, and left out),
3. embeds the web fonts the drawing imports (Google Fonts and Bunny Fonts
   only),
4. renders it to a PNG at twice its size, uploads it as an attachment of the
   post and puts it in the draft.

The SVG is kept in the chart library, so a chart can be redone, downloaded or
reused in another post.

Two chart makers, chosen in the Charts tab:

- **My API key** (default): the key set in the outline settings (Anthropic or
  OpenAI), called from the browser. The hotkey draws the chart by itself.
- **My agent**: the request waits in the library. The writer's agent (Claude
  with their own skills, for instance) reads it through the MCP endpoint,
  draws it and sends it back. The open post picks the drawing up within a few
  seconds. The editor cannot wake an agent: the writer asks it to check for
  chart requests.

## Logo bank

PNG, JPEG, WebP or SVG, up to 400 KB each, by company name, with aliases
("Amazon Web Services, Amazon") and an optional version for dark backgrounds.
Chart makers get the names only, and place a logo with `logo:NAME`.

## Style pack

One file per writer or publication: the chart skill (the text of a
`SKILL.md`, pasted or loaded from a `.md`, `.zip` or `.skill` file) and a
post template in Markdown. A pack
can be exported and imported as a `.json` file, to share a house style. One
pack is active at a time.

## Agent access (MCP)

`POST /api/v1.0/mcp/` is a stateless MCP server (streamable HTTP, JSON-RPC).
It only accepts an agent token, created in the Agent tab and shown once:

- `Authorization: Bearer docs_…`, or
- the token as the last segment of the URL, for clients that only take a URL.

Tools: `list_sources`, `get_source`, `list_logos`, `get_logo`,
`get_style_pack`, `list_outlines`, `get_outline`, `list_chart_requests`,
`submit_chart`, `fail_chart_request`, and for the [workshop](./workshop.md)
`get_workshop` and `propose_workshop_change`. An agent reads the kit, answers
chart requests and proposes changes to the writer's setup. It cannot read or
change the text of a post, nor change the setup by itself.

## Check

- **Outline coverage**: the points of the outline never pulled into the
  draft, by section.
- **Figures**: every figure of the draft, as *traced* (pulled from a source
  holding it), *in your sources* (typed by hand and found in a dataset or a
  research document, rounding included) or *no source*. "Go to" selects the
  block. It is a prompt to look, not a verdict: a figure of a source can
  still be used wrongly.

The source trail behind it is stored per user and post:
`GET/PUT /api/v1.0/documents/{id}/trail/`.

## Publish

"Copy for Substack" puts the post on the clipboard as clean rich text:
footnotes numbered and listed under "Notes", the paywall marker made visible,
images embedded at Substack's width (1456 px). "Download images" gives them
as a `.zip`, for images that do not come through the paste. Tables are
flagged: Substack does not take them.

## API

All under `/api/v1.0/`, signed-in users only, each user seeing their own:
`shelf/` (`?document=<id>&library=1`), `logos/`, `charts/`, `style-packs/`,
`agent-tokens/`, and `documents/{id}/trail/`.

## Operating notes

- With an enforced `FRONTEND_CSP_POLICY`, `connect-src` must allow
  `https://api.anthropic.com`, `https://api.openai.com`,
  `https://fonts.googleapis.com` and `https://fonts.gstatic.com` (and
  `https://fonts.bunny.net` if used).
- Keys never reach the server: they stay in the browser of the writer.
- Agent tokens are stored hashed. Revoking one cuts the agent off at once.
