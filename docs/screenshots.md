# Screenshots

[← README](../README.md)

## How images are captured

Set `screenshot` to enable them. There are two ways an image is taken:

1. **Default: `modern-screenshot`** (`domToPng`) re-renders the visible page
   and crops it to the selection. No permission prompt, same in every browser.
   Canvas/WebGL, cross-origin iframes or some fonts can come out differently.
2. **Pixel-perfect** (checkbox in the selection bar, Chrome/Edge only): the Screen
   Capture API (`getDisplayMedia` + `preferCurrentTab`) grabs a real frame of
   the tab. The browser asks once per page load: it must not remember this
   permission, so the share stays open for further images and feedbacks. It ends
   when the user unticks the checkbox, stops it in the browser or reloads the
   page; until then the browser shows that the tab is shared. Falls back to 1.
   when denied.

Off-screen elements are scrolled into view first.

**Whole page** captures everything the page scrolls through, not just the
visible part; it is always a DOM render. A page too long for one readable
image (beyond about 13000 px at a width of 1280) is not shrunk until nothing
can be read: the part around the current position is captured and the dialog
says so. In the editor, an image much taller than its pane is shown at full
width and scrolls (two fingers on touch screens, one finger draws).

While a DOM render runs, a bar says so and offers _Cancel_ (or Escape): the
form opens without the image, and the capture can be repeated, replaced by an
upload or left out. If a capture fails, the dialog says that too. An image or
font of the page that does not load within 5 s is left out of the screenshot.
Marks drawn on a screenshot stay undoable while the dialog is open, also after
looking at another image in between.

## Timer

Menus, dropdowns and tooltips close when the user clicks _Whole screen_.
**With timer** (selection bar, and the empty dropzone in the dialog) starts a
countdown instead: the page stays usable, the user opens what they want to
show, and the whole viewport is captured when the countdown ends. _Cancel_
or Escape goes back to where the timer was started. With _Pixel-perfect_ the
browser asks for the share before the countdown starts.

`captureUi` picks the controls:

- `'simple'` (default): _With timer (3 s)_ with a short explanation above the
  bar.
- `'expert'`: a compact _Timer_ button with a 3/5/10 s picker, and shortcuts
  that need no click, so an open menu stays open: **Alt+Shift+S** (⌥⇧S)
  captures the viewport now, **Alt+Shift+T** (⌥⇧T) starts the timer. They work
  while the widget is closed or selecting and take precedence over the page.

![Expert selection bar: Timer button with the ⌥⇧T hint and a 3 s picker](images/05-expert.png)

## Adding and editing images

Images from other sources can be added while the form is open: drop them on
the dialog (without an image the left side is a dropzone you can also click),
paste them (Ctrl+V / ⌘V), or pick files via “Upload image” / the “+” tile.
The user draws on the image shown large; each stroke is merged into the PNG
right away, and the thumbnails switch between images.
Any browser-readable format is converted to PNG and downscaled to at most
2560 px on the longest edge to keep the payload small.
Pasting into a text field that also receives text (e.g. cells copied from
Excel) inserts the text only.

Screenshots are delivered as base64 PNG data URLs (`screenshots: string[]`, plus
`screenshot` = the first, for backward compatibility).

## Masking

Screenshots show the page as the user sees it, including customer data. Three
ways to keep it out:

- **`data-feedback-mask`** on any element: it is blacked out in every
  screenshot — the element's box and anything overflowing it. Password inputs
  are always masked.
- **`mask`** prop: extra CSS selectors, e.g. `mask={['.iban', '[data-pii]']}`.
- **Redact** tool in the image editor: the user blacks out areas by hand.

Masks are painted onto the image before it reaches the dialog, so the hidden
pixels never leave the browser. Where an opaque element (e.g. an open menu)
lies on top of a masked one, that part is not blacked out; anything
translucent, rotated or clipped keeps the mask. Undo in the editor only removes the user's own
marks.
