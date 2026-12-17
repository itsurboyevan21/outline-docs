# Workshop: the editor as a set of packages

The workshop is where a writer bends the editor to how they work. The writing
tools are no longer part of the editor itself: they belong to **packages**, and
every feature of a package sits behind a switch.

This is the first step of the malleable editor. It only holds switches. The
history of changes with undo, the interview, recipes and sandboxed code blocks
build on the same settings file.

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
  "Import a setup" loads one. Only switches are read from a file.
- The style pack and the logo bank keep their own file, in the Style tab of
  the [writing kit](./writing-kit.md).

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
- The last settings seen are kept in the browser, per user, so that a tool
  turned off does not flash on while a page loads.
