# Focus mode

A way to write with nothing else on the screen. While it is on:

- the page goes full screen, and the side panels and the top bar step aside;
- the colours dim to a night palette;
- a pixel-art forest fills the left and right margins;
- a slow lo-fi loop plays.

![The editor in focus mode](./assets/focus-mode.png)

## Using it

| | |
|---|---|
| Turn it on | the tree button of the document bar, or `Ctrl+Alt+F` (`Cmd+Alt+F` on macOS) |
| Leave | `Esc`, the same shortcut, or **Exit** in the small bar at the bottom |
| Music | **Music on / off** and the volume slider in that bar; both are remembered on the device |

The bar at the bottom fades a few seconds after arriving and comes back under
the pointer. The top bar is hidden but still reachable with the keyboard, and
find & replace still opens.

The forest needs room: it is not drawn when a margin is under 72 pixels wide,
and the button is not offered on small screens. With "reduce motion" set on the
device, the fireflies and the stars stay still.

## How it is made

Nothing is downloaded and there is no asset to license:

- the forest is generated from a seed and painted on a canvas
  (`doc-focus-mode/utils/forest.ts`), so it fits any margin size;
- the music is synthesised in the browser with the Web Audio API
  (`doc-focus-mode/utils/lofi.ts`): chords, bass, drums and vinyl crackle.

The feature lives in `src/frontend/apps/impress/src/features/docs/doc-focus-mode`
and restyles the page from the outside, through a `data-focus-mode` attribute
on `<html>`: the editor and the layout do not know about it.

## Limits

- In full screen, browsers keep `Esc` for themselves: it leaves the focus mode
  even when a menu is open. In a window, `Esc` closes the open menu first.
- The menus of the editor (slash menu, formatting toolbar) keep their light
  colours.
