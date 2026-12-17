# Workshop: the editor as a set of packages

The workshop is where a writer bends the editor to how they work. The writing
tools are no longer part of the editor itself: they belong to **packages**, and
every feature of a package sits behind a switch.

These are the first four steps of the malleable editor: the switches, the
safety net around every change (history, undo, try first, safe mode), the
interview that proposes changes, and recipes. Sandboxed code blocks build on
the same settings file and go through the same history.

## For the writer

The sliders button of the top bar opens the workshop. It is there for every
signed-in editor of a document, whatever is switched off.

- A tool that is off disappears from the bar, the slash menu, the `+++` menu
  and the shortcuts. Nothing made with it is deleted: turning it back on
  brings everything back.
- "All of these tools" turns a whole package off and remembers its switches.
- A feature can need another one: the logo bank needs charts. Its switch is
  kept, and it comes back with what it needs.
- "Export my setup" downloads the switches as one `.docs-setup.json` file.
  "Import a setup" loads one. Only switches and recipes are read from a
  file, and it is tried first.
- The style pack and the logo bank keep their own file, in the Style tab of
  the [writing kit](./writing-kit.md).

## Changing without fear

- **History.** Every change is a numbered entry with a sentence saying what
  it did. The last 200 are kept.
- **Undo** takes one change back and leaves the later ones. A value changed
  again since is more recent and stays: when nothing is left to take back,
  the editor says so.
- **Go back here** returns the whole setup to how an entry left it.
- Undo and going back are entries too, so they can be undone.
- **Try first.** A proposed setup (an imported file today, a proposal of the
  writer's agent later) is on in the current tab only. "Keep" saves it as one
  entry, "Drop" forgets it. Closing the tab drops it.
- **Safe mode** starts the editor with every package off, in the current tab
  only, without touching the setup: from the workshop, or with
  `?safe-mode=1` in the address (`?safe-mode=0` ends it).

While a change is tried or safe mode is on, the workshop button says so.

## The interview

The interview asks a writer how they work, then leaves a "How I write" text
and changes to try. It costs the instance nothing: it runs on the writer's
own model, by one of two routes.

- **My API key.** "Start the interview" in the workshop. The model asks up
  to eight questions, one at a time, from the browser with the key of the
  outline settings.
- **My agent.** The writer connects their agent in the Agent tab of the kit
  and asks it to interview them. The agent reads the setup with
  `get_workshop`, which also tells it how to run the interview, and answers
  with `propose_workshop_change`.

Either way the result is the same: **proposals**. A model can only propose.

- Each proposal has a sentence, a reason and the switches it sets. "Try"
  turns it on in the tab, "Keep" saves it, "Drop" forgets it.
- A kept proposal is an entry of the history, marked as made by the agent.
- A proposal is applied to the setup as it is when it is kept: it only sets
  its own switches.
- "How I write" is the writer's to edit, in the workshop. A proposal can
  carry a new text, which replaces it only when kept.
- The workshop button shows how many proposals wait. An agent cannot have
  more than 20 waiting.

## Recipes: commands without code

A recipe is a command of the slash menu that a writer, the interview or
their agent makes without writing code. Recipes are listed under "My
commands", in the workshop and in the slash menu.

- **Asks my model**: an instruction sent to the writer's own model, on their
  key, with the paragraph at the cursor and, if the recipe says so, the shelf
  of the post. The answer is inserted under the paragraph the command was
  called from, as text, a list or a table.
- **Inserts a text as is**: a template in Markdown. No model is called.

A recipe can do nothing else. It cannot read the rest of the draft, reach
the network or change the editor. What each one reaches is written under its
name, and in a proposal before it is kept.

Recipes live in the settings file, so adding or removing one is an entry of
the history, a proposal can carry one, a setup file carries them, and safe
mode turns them all off.

```json
{
  "id": "counter-argument",
  "name": "Counter-argument",
  "description": "The strongest objection to this paragraph",
  "kind": "ask",
  "input": "paragraph",
  "source": null,
  "prompt": "Give the strongest counter-argument to this paragraph.",
  "output": "text"
}
```

`source` is `{"kind": "shelf"}` or nothing today. It is where the data
connectors of a package will plug in.

## The first package: "How Evan writes"

| Feature | What its switch covers |
| --- | --- |
| `pull` | Outline button, `+++`, `Ctrl/⌘ + Shift + O`, "Pull from outline" |
| `shelf` | Shelf tab, and the figures of the shelf in `+++` |
| `charts` | `Ctrl/⌘ + Shift + G`, "Chart this paragraph", Charts tab, charts in `+++` |
| `logos` | Logos tab (needs `charts`) |
| `style` | Style tab |
| `agent` | Agent tab |
| `check` | Check tab |
| `publish` | Publish tab, "Paywall marker" |

The Kit button goes when none of its tabs is left.

## For developers

- A package is declared by a manifest
  (`features/docs/doc-workshop/packages/`): an id, a version and its
  features, each with the features it requires.
- `useFeatures().has('charts')` is the one question every entry point of a
  tool asks. A new entry point of an existing tool must ask it too.
- The settings only hold what differs from the defaults
  (`utils/profile.ts`), so a feature added to a package later is on for
  everyone who did not opt out:

  ```json
  {
    "schema": 1,
    "packages": {
      "how-evan-writes": { "features": { "charts": false } }
    }
  }
  ```

- `GET/PUT /api/v1.0/workshop/profile/` reads and replaces the settings of
  the signed-in user. The backend checks the shape of the switches and the
  size (64 KB), and keeps the rest as sent: the frontend owns the meaning of
  the file.
- A `PUT` takes a `summary`, the sentence of its history entry. Settings
  that change nothing leave no entry.
- `GET /api/v1.0/workshop/changes/` lists the entries, newest first.
  `POST /api/v1.0/workshop/changes/{id}/undo/` and `…/restore/` answer with
  the new settings. Undo answers `409` when nothing is left to take back.
- Undo works on the tree of settings, not on their meaning
  (`core/services/workshop.py`): it will hold for recipes and blocks as it
  does for switches. Every writer of the settings must go through
  `workshop.apply`, or the change cannot be undone.
- `PATCH /api/v1.0/workshop/profile/` saves `about`, the "How I write" text.
- `GET/POST /api/v1.0/workshop/proposals/` lists the waiting proposals and
  notes one; `POST …/{id}/keep/` and `…/{id}/drop/` answer it. Switches
  naming a package or a feature that does not exist are refused.
- Recipes are checked wherever they come in (`clean_recipe` on the backend,
  `cleanRecipe` on the frontend), and only the fields of a recipe are kept.
  A proposal adds one with `{"action": "add", "recipe": {…}}` and removes
  one with `{"action": "remove", "id": "…"}` in its `recipes`.
- What an agent is told about the packages is in
  `core/workshop_packages.py`. A test keeps it in step with the manifest of
  the frontend: a feature added to one must be added to the other.
- The last settings seen are kept in the browser, per user, so that a tool
  turned off does not flash on while a page loads.
