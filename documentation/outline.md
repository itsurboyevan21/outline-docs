# Hidden outline and "Pull from outline"

A writer uploads their outline once. It then disappears from view, and they
write the draft from scratch. Whenever they need a point from the outline,
they type `+++`: a menu opens at the cursor, leading with the data point,
chart or argument that fits the paragraph best.

- Keep typing after `+++` to filter the outline by words.
- The sections of the outline are listed under the matches: `Enter` on one
  opens it, to browse the outline as a tree.
- `Enter` inserts the highlighted point and leaves the cursor on a fresh line.
- `Esc` closes the menu and leaves the text as typed. Nothing is ever
  suggested unless the writer asks.

`Ctrl/⌘ + Shift + O` and `/outline` in the slash menu open the same menu
without typing the trigger. The **Outline** button of the top bar manages the
outline itself (upload, replace, remove, LLM key).

## How it works

- **Upload**: a `.docx`, `.md`, `.txt` or `.html` file, or a paste (rich text
  copied from Google Docs or Word keeps its bullets, tables and images). The
  file is read in the browser. Its images are uploaded as attachments of the
  document.
- **Splitting**: headings give context; every bullet, paragraph, table and
  image becomes one pullable point, sub-bullets included. A point is tagged
  *data* (it holds a figure), *chart* (image, or a line starting with
  `Chart:`) or *argument*. Leading labels such as `Data:` or `Argument:` are
  honoured and removed. A `Chart: …` line right above an image becomes the
  caption of that image.
- **Storage**: `GET/PUT/PATCH/DELETE /api/v1.0/documents/{id}/outline/`
  (`DocumentOutline` model). An outline belongs to one user on one document:
  collaborators never see it. Only signed-in users who can edit the document
  can have one.
- **Matching**: runs in the browser, with no LLM and no server cost. A small
  sentence-embedding model (`Xenova/all-MiniLM-L6-v2`, about 23 MB, downloaded
  once from Hugging Face and cached by the browser) ranks the points by
  meaning, with a keyword score (BM25) as a tie-breaker. While the model loads,
  or when it cannot load, keyword matching alone is used. Points already
  pulled are marked and rank lower.
- **Insert**: the point goes after the paragraph at the cursor (bullets
  become paragraphs).
- **Weave in** (optional): `Alt + Enter` asks an LLM to write the one to three
  sentences that carry the point into the draft. The writer brings their own
  API key (Anthropic or OpenAI), set in the outline settings. The key is kept
  in the browser's local storage and sent straight to the provider: the
  instance never sees it and never pays for the calls.

## Operating notes

- The WebAssembly runtime of the matcher is copied from `node_modules` by
  `scripts/copy-ort-wasm.mjs` (to `public/assets/ort/` before `yarn dev`, to
  `out/assets/ort/` after `yarn build`) and served by the app itself.
- With an enforced `FRONTEND_CSP_POLICY`, `connect-src` must allow
  `https://huggingface.co` and the hosts it redirects model downloads to
  (the base policy of [env.md](env.md) allows any `https:` host), and
  `https://api.anthropic.com` / `https://api.openai.com` for "weave in".
- No new environment variable, no new service.
