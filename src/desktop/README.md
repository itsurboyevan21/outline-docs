# Mac app

A native window around the hosted editor. There is one codebase, the web app:
this is a small shell (about 10 MB, built with [Tauri](https://tauri.app)) that
opens it, so every update of the server shows up in the app without a new
download.

## What it adds to a browser tab

- A window and a Dock icon of its own, which remember their size and place.
- A menu bar with the usual shortcuts:

  | | |
  | --- | --- |
  | New Document | ⌘N |
  | Focus Mode | ⌥⌘F |
  | Enter Full Screen | ⌃⌘F (fn F) |
  | All Documents | ⇧⌘H |
  | Back, Forward | ⌘[ , ⌘] |
  | Reload | ⌘R |
  | Zoom In, Zoom Out, Actual Size | ⌘= , ⌘- , ⌘0 |
  | Change Server… | ⌘, |

- **True full screen for the focus mode.** Entering the focus mode, from the
  menu, the shortcut or the button of the page, moves the window into the
  native macOS full screen, and leaving it brings the window back.
- Links that leave the editor open in the default browser.
- Exports (Word, PDF, Markdown) are saved in Downloads and shown in Finder.

## Getting the app

GitHub builds it: open the latest run of the
[Mac app workflow](../../.github/workflows/desktop.yml) and download the
`outline-docs-mac` artifact, or take the `.dmg` of a
[release](../../../../releases). Open the `.dmg` and drag the app to
Applications.

Until the app is signed with an Apple Developer certificate (below), macOS
blocks the first launch: open **System Settings → Privacy & Security**, scroll
to "Outline Docs was blocked", and click **Open Anyway**. Once.

On first launch the app asks for the address of the server (the one set up
with [deploy/cloud](../../deploy/cloud/README.md)). Builds made with
`OUTLINE_DOCS_URL` set skip that question.

## Releasing

1. Set the version in `src-tauri/tauri.conf.json` and `src-tauri/Cargo.toml`.
2. Tag the commit `desktop-v<version>` and push the tag. The workflow builds a
   universal app (Apple Silicon and Intel) and publishes the `.dmg` as a
   GitHub release.

Repository settings the workflow reads (Settings → Secrets and variables →
Actions), all optional:

| Name | Kind | |
| --- | --- | --- |
| `OUTLINE_DOCS_URL` | variable | The server the app opens, for example `https://write.yourdomain.com` |
| `APPLE_CERTIFICATE` | secret | The *Developer ID Application* certificate, exported as `.p12`, in base64 |
| `APPLE_CERTIFICATE_PASSWORD` | secret | The password of the `.p12` |
| `APPLE_SIGNING_IDENTITY` | secret | `Developer ID Application: Your Name (TEAMID)` |
| `APPLE_ID`, `APPLE_PASSWORD`, `APPLE_TEAM_ID` | secrets | Apple account, an app-specific password and the team, for notarization |

With the certificate the app is signed and notarized, and opens without any
warning. It needs the [Apple Developer Program](https://developer.apple.com/programs/)
($99 a year). See the [Tauri signing guide](https://v2.tauri.app/distribute/sign/macos/).

## Working on it

```bash
cd src/desktop
npm install
npm run dev          # runs the app, rebuilt when the Rust code changes
npm run build        # the .app and the .dmg, in src-tauri/target/release/bundle
```

Needs [Rust](https://rustup.rs) and, on a Mac, the Xcode command line tools.

| File | |
| --- | --- |
| `src-tauri/src/main.rs` | The window, the menu, the four commands |
| `src-tauri/src/bridge.js` | Injected in every page: focus mode, links. The web app needs no change to run in the app |
| `ui/` | The one bundled page, asking for the server |
| `icon.png` | Source of the icons: `npm run icons` regenerates `src-tauri/icons` |

### Security

The hosted editor is a remote page, so it is given almost nothing: its origin,
and no other, may call `set_fullscreen` and `open_external` (which only opens
`http`, `https` and `mailto` links). It cannot read the settings, change the
server, or reach any Tauri API. The grant is made at run time for the chosen
server (`grant_server` in `main.rs`).
