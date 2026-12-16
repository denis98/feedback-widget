# @denis98/feedback-widget

[![npm version](https://img.shields.io/npm/v/@denis98/feedback-widget.svg)](https://www.npmjs.com/package/@denis98/feedback-widget)
[![CI](https://github.com/denis98/feedback-widget/actions/workflows/ci.yml/badge.svg)](https://github.com/denis98/feedback-widget/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](./LICENSE)

Lightweight, open-source feedback widget for React. Users report bugs, request
features, or leave general feedback — optionally with **screenshots** (full
page, a clicked element, or a freely drawn region) that they **draw on** right
in the dialog. Submissions are delivered to any webhook (e.g. a ticket system).
Types, fields, texts and colours are configurable.

## Features

- 🎯 **Flexible selection** — click a single element, **drag a region** over
  several components, pick a registered zone, or capture the full screen.
- 🖼 **Screenshots without permission prompts** — rendered from the DOM in
  every browser; an optional **Pixelgenau** toggle uses the Screen Capture API
  for an exact image (one prompt per feedback, not per image).
- ⏱ **Timer** — _Mit Timer_ counts down, the user opens the menu or tooltip
  that would close on a click, and the capture runs without another click.
- ✏️ **Draw on the image** — the dialog shows the screenshot large, with pen,
  rectangle, colours, undo and clear; inputs sit to the right.
- 🕶 **Redaction** — a _Schwärzen_ tool blacks out areas for good, and
  elements marked `data-feedback-mask` (plus password inputs) are blacked out
  automatically in every screenshot.
- 🩺 **Diagnostics** — console warnings/errors, uncaught errors, failed
  requests and navigations before the feedback are attached; the submitter sees
  them and can untick them. `beforeSend` filters the payload.
- 📴 **Offline queue** — feedback that cannot be delivered is kept in
  IndexedDB and sent once the connection is back.
- ⌨️ **Keyboard and screen readers** — Escape, focus trap, focus moves into the
  widget and back to where it came from.
- 🧱 **Isolated** — rendered in a shadow root, so the page's CSS can't break it;
  usable without React via `mountFeedbackWidget` or a `<script>` tag.
- 🗂 **Multiple screenshots** per submission; add more via “Weiteres Bild”,
  even after navigating to another page, or add images from other tools:
  dropzone, paste (Ctrl+V / ⌘V) or file picker.
- 🏷 **Your own feedback types** — pick, order and relabel the built-in ones or
  add your own (`types`).
- 🎨 **Your colours** — brand colour and palette for light and dark mode.
- 📝 **Flexible form schema** — declare your own `fields`; values map to the
  submitter (`user`) or arbitrary `custom` data.
- ✉️ **Contact + thank-you** — optional name/email so you can follow up.
- 🔌 **Webhook delivery** with retry and optional HMAC signing. Zero UI dependencies (inline styles).

## Install

```bash
npm install @denis98/feedback-widget
```

Peer dependencies: `react` and `react-dom` (>= 18).

## Usage

```tsx
import { FeedbackProvider } from '@denis98/feedback-widget';

export function App() {
  return (
    <FeedbackProvider
      webhookUrl="/api/feedback"
      selectionMode="pixel" // click an element OR drag a region
      screenshot
      collectContact // optional name + email fields
      user={{ id: '42', email: 'a@b.c', name: 'Ada' }}
    >
      <YourApp />
    </FeedbackProvider>
  );
}
```

The provider renders a floating trigger button and the feedback modal. Pass a
custom `trigger` render-prop to replace the button, or `trigger={null}` to drive
the widget yourself via [`useFeedbackContext()`](#usefeedbackcontext).

### Without React

Apps without React (Vue, Angular, server-rendered pages) mount the widget with
one call; zones come from `data-feedback-zone` attributes:

```js
import { mountFeedbackWidget } from '@denis98/feedback-widget'; // needs react + react-dom installed

const widget = mountFeedbackWidget({ webhookUrl: '/api/feedback', screenshot: true });
document.querySelector('#help').addEventListener('click', () => widget.open());
widget.update({ user: { id: '42', email: 'a@b.c' } }); // e.g. after login
widget.destroy();
```

Or with a `<script>` tag, React included (~75 KB gzipped):

```html
<script src="https://unpkg.com/@denis98/feedback-widget/dist/feedback-widget.global.js"></script>
<script>
  FeedbackWidget.mount({ webhookUrl: '/api/feedback', screenshot: true, locale: 'de' });
</script>
```

The instance has `open()`, `close()`, `update(options)` and `destroy()`.

The screenshots below show the `<script>` tag version (`locale: 'de'`) in a
plain HTML page; the React provider looks the same.

### Flow

1. **Trigger** — hovering the floating button shows one button per feedback
   type; clicking one starts the report with that type preselected.

   ![Invoice app with the floating Feedback button, hovered: Bug, Feature, Allgemein](docs/images/01-trigger.png)

2. **Selection** — the user drags a region or clicks an element (see
   [Selection modes](#selection-modes)). The bar at the bottom also offers
   _Ganzer Bildschirm_ (the visible part), _Ganze Seite_ (the whole page with
   everything scrolled out of view; only shown when the page scrolls),
   _Ohne Screenshot_, _Mit Timer_ (see [Timer](#timer)) and the _Pixelgenau_
   checkbox.

   ![A region dragged over three table columns; the bar below offers Ganzer Bildschirm, Ohne Screenshot and Mit Timer](docs/images/02-selection.png)

3. **Dialog** — with `screenshot` on, the dialog is wide: the current image on
   the left, drawable, with the thumbnails and a “+” tile below; the inputs on
   the right. Without an image the left side is a dropzone. On narrow screens
   the inputs move below the image. With `screenshot` off it is a compact form.

   ![Dialog with the captured region, a red box drawn around “NaN €”, and title and description filled in](docs/images/03-dialog.png)

4. **Submit** — the payload goes to `webhookUrl`; a returned ticket id/link is
   shown in the thank-you view.

   ![Thank-you view linking ticket #FB-128](docs/images/04-thanks.png)

## Props

| Prop               | Default                         | Purpose                                                           |
| ------------------ | ------------------------------- | ----------------------------------------------------------------- |
| `webhookUrl`       | —                               | Where the payload is `POST`ed (required).                         |
| `projectId`        | `'default'`                     | Sent as `payload.projectId`.                                      |
| `user`             | `null`                          | Known submitter, sent as `payload.user`.                          |
| `custom`           | `{}`                            | Extra data merged into `payload.custom`.                          |
| `types`            | `['bug', 'feature', 'general']` | Offered feedback types — see [Feedback types](#feedback-types).   |
| `selectionMode`    | `'hybrid'`                      | See [Selection modes](#selection-modes).                          |
| `autoDiscovery`    | `true`                          | Treat elements with `data-feedback-zone` as zones.                |
| `screenshot`       | `false`                         | Enable screenshots, the image pane and image upload.              |
| `screenshotCursor` | `false`                         | Include the mouse cursor (Pixelgenau only).                       |
| `mask`             | `[]`                            | Extra selectors to black out — see [Privacy](#privacy).           |
| `captureUi`        | `'simple'`                      | `'expert'`: shortcuts and countdown length — see [Timer](#timer). |
| `collectContact`   | `false`                         | Add optional name + e-mail inputs.                                |
| `fields`           | `[]`                            | Your own inputs — see [Form fields](#form-fields).                |
| `showType`         | `true`                          | Show the type selector in the form.                               |
| `showUrl`          | `true`                          | Show the page URL in the form (always transmitted).               |
| `position`         | `'bottom-right'`                | Corner of the floating trigger.                                   |
| `theme`            | `'auto'`                        | `'light'`, `'dark'` or follow the system.                         |
| `colors`           | —                               | Light-mode colours — see [Colours](#colours-and-theme).           |
| `darkColors`       | —                               | Dark-mode colours.                                                |
| `locale`           | `'en'`                          | Built-in texts: `'en'` or `'de'`.                                 |
| `messages`         | —                               | Override any text — see [Localization](#localization).            |
| `retry`            | 3 retries, exponential backoff  | `{ maxRetries, baseDelay, maxDelay, backoffFactor }`.             |
| `secret`           | —                               | Sign the body (`X-Feedback-Signature`, HMAC-SHA256).              |
| `diagnostics`      | `true`                          | Attach recent errors/requests — see [Diagnostics](#diagnostics).  |
| `beforeSend`       | —                               | Change or drop the payload before it is sent.                     |
| `offlineQueue`     | `true`                          | Queue undeliverable feedback — see [Offline](#offline-queue).     |
| `shadowDom`        | `true`                          | Render in a shadow root, isolated from the page's CSS.            |
| `onSuccess`        | —                               | Called with the webhook response.                                 |
| `onError`          | —                               | Called when delivery finally fails.                               |
| `trigger`          | floating button                 | Render-prop for your own button, or `null` for none.              |

## Selection modes

| Mode     | Behaviour                                                              |
| -------- | ---------------------------------------------------------------------- |
| `zone`   | Only `<FeedbackZone>` regions are selectable.                          |
| `pixel`  | Click an element or drag a free region.                                |
| `hybrid` | Zones take priority; element/region selection applies everywhere else. |
| `region` | Drag-to-select region only.                                            |
| `none`   | Skip selection and open the form directly.                             |

When `screenshot` is enabled the selection bar also offers **Ganzer
Bildschirm** and **Ohne Screenshot** (text-only).

## Feedback types

`types` sets which types are offered and in which order; the first is
preselected. Use the built-in ids (`bug`, `feature`, `general`, labelled by the
locale) and/or your own:

```tsx
<FeedbackProvider
  webhookUrl="/api/feedback"
  types={[
    'bug',
    { id: 'question', label: 'Frage zur Abrechnung', shortLabel: 'Frage' },
    { id: 'data', label: 'Falsche Daten', icon: '⚠' },
  ]}
/>
```

`label` is shown in the form, `shortLabel` on the floating trigger (defaults to
`label`), `icon` before both (default: none). The `id` is sent as
`payload.type`. Pass an object with a built-in id to relabel it.

## Screenshots

Capture strategy:

1. **Default: `modern-screenshot`** (`domToPng`) re-renders the visible page
   and crops it to the selection. No permission prompt, same in every browser.
   Canvas/WebGL, cross-origin iframes or some fonts can come out differently.
2. **Pixelgenau** (checkbox in the selection bar, Chrome/Edge only): the Screen
   Capture API (`getDisplayMedia` + `preferCurrentTab`) grabs a real frame of
   the tab. The browser asks once; the share stays open for further images and
   ends when the feedback is sent or closed. Falls back to 1. when denied.

Off-screen elements are scrolled into view first.

### Timer

Menus, dropdowns and tooltips close when the user clicks _Ganzer Bildschirm_.
**Mit Timer** (selection bar, and the empty dropzone in the dialog) starts a
countdown instead: the page stays usable, the user opens what they want to
show, and the whole viewport is captured when the countdown ends. _Abbrechen_
or Escape goes back to where the timer was started. With _Pixelgenau_ the
browser asks for the share before the countdown starts.

`captureUi` picks the controls:

- `'simple'` (default): _Mit Timer (3 s)_ with a short explanation above the
  bar.
- `'expert'`: a compact _Timer_ button with a 3/5/10 s picker, and shortcuts
  that need no click, so an open menu stays open: **Alt+Shift+S** (⌥⇧S)
  captures the viewport now, **Alt+Shift+T** (⌥⇧T) starts the timer. They work
  while the widget is closed or selecting and take precedence over the page.

  ![Expert selection bar: Timer button with the ⌥⇧T hint and a 3 s picker](docs/images/05-expert.png)

Images from other sources can be added while the form is open: drop them on
the dialog (without an image the left side is a dropzone you can also click),
paste them (Ctrl+V / ⌘V), or pick files via “Bild hochladen” / the “+” tile.
The user draws on the image shown large; each stroke is merged into the PNG
right away, and the thumbnails switch between images.
Any browser-readable format is converted to PNG and downscaled to at most
2560 px on the longest edge (`MAX_IMAGE_EDGE`) to keep the payload small.
Pasting into a text field that also receives text (e.g. cells copied from
Excel) inserts the text only.

Screenshots are delivered as base64 PNG data URLs (`screenshots: string[]`, plus
`screenshot` = the first, for backward compatibility).

## Privacy

Screenshots show the page as the user sees it, including customer data. Three
ways to keep it out:

- **`data-feedback-mask`** on any element: it is blacked out in every
  screenshot — the element's box and anything overflowing it. Password inputs
  are always masked.
- **`mask`** prop: extra CSS selectors, e.g. `mask={['.iban', '[data-pii]']}`.
- **Schwärzen** tool in the image editor: the user blacks out areas by hand.

Masks are painted onto the image before it reaches the dialog, so the hidden
pixels never leave the browser. Where an opaque element (e.g. an open menu)
lies on top of a masked one, that part is not blacked out; anything
translucent, rotated or clipped keeps the mask. Undo in the editor only removes the user's own
marks.

## Diagnostics

While the provider is mounted it records the last 50 console warnings/errors,
uncaught errors and unhandled rejections, failed requests (`fetch` and XHR with
status ≥ 400 or a network error, failed `<img>`/`<script>` loads) and SPA
navigations. URLs are stored without query string and hash; messages are cut
at 500 characters. When the widget opens, the entries so far are attached as
`payload.diagnostics`; the form shows _Technische Details anhängen (n)_ with
the list, and the submitter can untick it.

Turn it off with `diagnostics={false}`, or filter with `beforeSend`:

```tsx
<FeedbackProvider
  webhookUrl="/api/feedback"
  beforeSend={(payload) => ({
    ...payload,
    diagnostics: payload.diagnostics.filter((d) => d.category !== 'console'),
  })}
/>
```

`beforeSend` may return a new payload, the same one, or `null` to drop it (the
submitter still sees the thank-you view). It may be async.
`getDiagnostics()` returns the current entries, e.g. for your own error dialog.

## Offline queue

When delivery fails for a reason that may pass (offline, network error, 5xx or
429 after the retries), the payload is stored in IndexedDB and the dialog says
it will be sent later. The queue is flushed when the browser comes back online,
when the tab becomes visible again and whenever the widget mounts; `onSuccess`
fires then. A 4xx rejection is not queued: the error shows and the draft stays.
Entries expire after 7 days, at most 20 are kept, and two open tabs never send
the same entry at once. A delivery whose response got lost is sent again, so
de-duplicate by `feedbackId` on the receiving side. Turn it off with
`offlineQueue={false}` (e.g. on shared computers).

## Keyboard

Tab reaches the floating button and moves straight into the type buttons; Enter
starts. During selection, focus sits on _Ganzer Bildschirm_ and Escape cancels
(back to the form if a draft exists); during the timer countdown Escape stops
it. In the dialog the title field has focus,
Tab stays inside, and Escape closes — after asking, when text or images would
be lost. On close, focus returns to where it was.

## Styling isolation

The widget renders into a shadow root on a host element at the end of
`<body>` (`[data-feedback-host]`), so global rules like `button { … }` or
resets do not reach it. Its styles are applied through a constructable
stylesheet, which a strict CSP allows. Pass `shadowDom={false}` to render into
the page instead, e.g. to style it from outside or in tests that query
`document` directly.

## Form fields

The right-hand side of the dialog is built from these parts:

| Part                  | Controlled by                                                                              | Default |
| --------------------- | ------------------------------------------------------------------------------------------ | ------- |
| Feedback type buttons | `showType`                                                                                 | shown   |
| Page URL              | `showUrl`                                                                                  | shown   |
| Title (required)      | always shown                                                                               | —       |
| Description           | always shown                                                                               | —       |
| Name + e-mail         | `collectContact`                                                                           | hidden  |
| Your own inputs       | `fields` (text, e-mail, textarea, select; required or optional; hidden with a fixed value) | none    |

A form without contact fields simply leaves out `collectContact`.

```tsx
<FeedbackProvider
  webhookUrl="/api/feedback"
  fields={[
    { name: 'name', label: 'Name', type: 'text', mapTo: 'name' },
    { name: 'email', label: 'E-Mail', type: 'email', mapTo: 'email' },
    {
      name: 'severity',
      label: 'Severity',
      type: 'select',
      options: [
        { value: 'low', label: 'Low' },
        { value: 'high', label: 'High' },
      ],
    },
  ]}
>
  {/* … */}
</FeedbackProvider>
```

`mapTo` fields go into `payload.user`; everything else into `payload.custom`.

To send known data (e.g. the logged-in user's contact) **without showing an
input**, mark a field `hidden` and give it a `defaultValue` — it's submitted
silently and skips validation:

```tsx
fields={[
  { name: 'email', label: 'E-Mail', type: 'email', mapTo: 'email', hidden: true, defaultValue: user.email },
  { name: 'plan', label: 'Plan', hidden: true, defaultValue: user.plan },
]}
```

(For just the user's identity, the `user` prop already lands in `payload.user`
with no fields at all.)

## Localization

Two message packs ship built in: `en` (default) and `de`. Pick one with `locale`:

```tsx
<FeedbackProvider webhookUrl="/api/feedback" locale="de">
  {/* … */}
</FeedbackProvider>
```

Override individual strings — or add a whole new language — with `messages`
(deep-merged onto the chosen `locale` pack, so you only specify what changes):

```tsx
<FeedbackProvider
  webhookUrl="/api/feedback"
  locale="de"
  messages={{
    form: { submit: 'Abschicken', heading: 'Feedback' },
    success: { heading: 'Vielen Dank!' },
  }}
>
  {/* … */}
</FeedbackProvider>
```

Interpolated strings use `{token}` placeholders (e.g. `selection.region:
"Area {width}×{height}"`). The full `Messages` type, the built-in packs
(`builtinMessages`) and the `resolveMessages` / `format` helpers are exported
for building a complete custom language:

```ts
import { builtinMessages, type Messages, type DeepPartial } from '@denis98/feedback-widget';

const fr: DeepPartial<Messages> = { trigger: { open: 'Retour' }, form: { submit: 'Envoyer' } };
```

Two display-only flags let you hide elements that are redundant in your setup
(the data is still transmitted): `showType={false}` (type chosen via the hover
trigger) and `showUrl={false}` (page URL stays in `context.url` and the
description).

## Colours and theme

`theme` picks light, dark or `auto` (follows the system). `colors` overrides the
light palette, `darkColors` the dark one. Your brand colours (`primary`,
`onPrimary`) from `colors` carry over to dark mode unless `darkColors` sets
them, so a brand colour usually needs one line:

```tsx
<FeedbackProvider webhookUrl="/api/feedback" colors={{ primary: '#0f766e' }} />
```

| Key               | Used for                                                    | Light     | Dark      |
| ----------------- | ----------------------------------------------------------- | --------- | --------- |
| `primary`         | Trigger, primary buttons, selected type and image, dropzone | `#2563eb` | `#2563eb` |
| `onPrimary`       | Text on `primary`                                           | `#ffffff` | `#ffffff` |
| `background`      | Dialog and type picker                                      | `#ffffff` | `#1f2937` |
| `text`            | Text                                                        | `#111827` | `#f9fafb` |
| `mutedText`       | Hints, placeholders                                         | `#6b7280` | `#9ca3af` |
| `border`          | Borders and dividers                                        | `#e5e7eb` | `#374151` |
| `inputBackground` | Inputs and secondary buttons                                | `#f9fafb` | `#374151` |

Any CSS colour works. Selected states are a light tint of `primary`
(`color-mix`). The drawing colours, the selection bar and the image editor's
dark toolbar stay fixed so they read well on any screenshot.

## Webhook payload

```ts
interface WebhookPayload {
  projectId: string;
  feedbackId: string; // UUID
  type: string; // 'bug' | 'feature' | 'general' or your own type id
  title: string;
  description: string;
  zone: ZoneInfo | null;
  context: { url; userAgent; viewport; timestamp; locale }; // url = affected page, captured when the widget opened
  user: { id?; email?; name? } | null;
  screenshot: string | null; // data:image/png;base64,…  (= screenshots[0])
  screenshots: string[];
  custom: Record<string, unknown>;
  diagnostics: { timestamp; category; level; message }[]; // see Diagnostics
}
```

The submitter's name/email (from the `user` prop or `mapTo` fields) and the
affected page URL are also appended to `description` as plain lines (`Name: …`,
`Email: …`, `Page: …`), so they show up in ticket text even if your sink only
renders the description. They remain available structured in `user` /
`context.url` too.

Return a `WebhookResponse` (`{ ticketId?, ticketUrl?, message? }`) to show a
confirmation linking to the created ticket. Set `secret` to sign the body
(`X-Feedback-Signature`, HMAC-SHA256). `formatters` (`toMarkdown`,
`toPlainText`, `toHTML`) help render the payload server-side.

## API reference

For your own trigger or UI, and for code that sends or captures outside the
widget. Everything here is exported from the package root.

### useFeedbackContext

Inside a `<FeedbackProvider>` this returns the widget's state and actions.
Outside one it throws.

```tsx
function ReportButton() {
  const { phase, openWidget, startTimer } = useFeedbackContext();
  return (
    <>
      <button disabled={phase !== 'idle'} onClick={openWidget}>
        Feedback
      </button>
      <button disabled={phase !== 'idle'} onClick={startTimer}>
        Feedback with timer
      </button>
    </>
  );
}

<FeedbackProvider webhookUrl="/api/feedback" trigger={null}>
  <ReportButton />
</FeedbackProvider>;
```

**Flow.** `phase` is `'idle'` → `'selecting'` → (`'countdown'`) →
`'capturing'` → `'form'`, and back to `'idle'` on close.

| Field                                       | What it does                                                                                                                                                                                                                                                 |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `phase`                                     | `'idle' \| 'selecting' \| 'countdown' \| 'capturing' \| 'form'`                                                                                                                                                                                              |
| `openWidget()`                              | Starts selection, or opens the form directly with `selectionMode="none"`.                                                                                                                                                                                    |
| `captureFullPage()`                         | Captures the whole page (see `captureFullPage` below) and opens the form.                                                                                                                                                                                    |
| `confirmSelection(zone?, clip?)`            | Captures (if screenshots are on) and opens the form. `zone` is a `ZoneInfo`; `clip` (`{ x, y, width, height }`, CSS px in the viewport) captures a free region instead. Without `zone` the current `selectedZone` is used; with neither, the whole viewport. |
| `skipSelection()`                           | Opens the form without a screenshot.                                                                                                                                                                                                                         |
| `addAnotherScreenshot()`                    | Back to selection; the draft is kept.                                                                                                                                                                                                                        |
| `cancelSelection()`                         | Leaves selection without capturing: back to the form if a draft exists, otherwise closes.                                                                                                                                                                    |
| `startTimer()`                              | Counts down `timerSeconds`, then captures the whole viewport. Call it from a click: with `pixelPerfect` the screen share is asked for first.                                                                                                                 |
| `cancelCountdown()`                         | Stops the countdown and goes back to where it started.                                                                                                                                                                                                       |
| `countdown`                                 | Seconds left; `0` when no countdown runs.                                                                                                                                                                                                                    |
| `timerSeconds`, `setTimerSeconds(s)`        | Countdown length.                                                                                                                                                                                                                                            |
| `pixelPerfect`, `setPixelPerfect(on)`       | Capture with the Screen Capture API instead of the DOM render (see [Screenshots](#screenshots)).                                                                                                                                                             |
| `closeWidget()`                             | Closes and throws the draft away, without asking.                                                                                                                                                                                                            |
| `draftDirty`                                | `true` when closing would lose text or images; ask before `closeWidget()`.                                                                                                                                                                                   |
| `draftType` / `setDraftType`                | Selected feedback type id.                                                                                                                                                                                                                                   |
| `draftTitle` / `setDraftTitle`              | Title field.                                                                                                                                                                                                                                                 |
| `draftDescription` / `setDraftDescription`  | Description field.                                                                                                                                                                                                                                           |
| `fieldValues`, `setFieldValue(name, value)` | Values of the [form fields](#form-fields), keyed by `name`.                                                                                                                                                                                                  |
| `screenshots`                               | Collected images as PNG data URLs.                                                                                                                                                                                                                           |
| `addScreenshot(dataUrl)`                    | Appends an image.                                                                                                                                                                                                                                            |
| `updateScreenshotAt(i, dataUrl)`            | Replaces an image (e.g. after editing).                                                                                                                                                                                                                      |
| `removeScreenshotAt(i)`                     | Removes an image.                                                                                                                                                                                                                                            |
| `selectedZone`, `setSelectedZone(z)`        | Zone the feedback is about, or `null`.                                                                                                                                                                                                                       |
| `pageUrl`                                   | Page URL taken when the widget opened; survives SPA navigation.                                                                                                                                                                                              |
| `diagnostics`                               | Diagnostic entries taken when the widget opened (see [Diagnostics](#diagnostics)).                                                                                                                                                                           |
| `zones`                                     | `Map` of registered zones by id.                                                                                                                                                                                                                             |
| `registerZone(zone)`, `unregisterZone(id)`  | What `<FeedbackZone>` and auto-discovery use; register zones by hand only for elements neither covers.                                                                                                                                                       |
| `config`                                    | The provider's props with defaults applied.                                                                                                                                                                                                                  |

The draft lives in the provider, so it survives the dialog closing for a
capture and navigation between captures.

### Screenshots

```ts
captureScreenshot(options?: ScreenshotOptions): Promise<string> // PNG data URL
```

| Option         | Default | What it does                                                                                                  |
| -------------- | ------- | ------------------------------------------------------------------------------------------------------------- |
| `targetEl`     | –       | Capture this element (scrolled into view first) instead of the viewport.                                      |
| `clip`         | –       | Capture this rectangle (CSS px in the viewport); wins over `targetEl`.                                        |
| `pixelPerfect` | `false` | Use the Screen Capture API. Needs a user gesture; falls back to the DOM render if it fails or is unsupported. |
| `cursor`       | `false` | Keep the mouse pointer in the image (matters with `pixelPerfect`; the DOM render draws none).                 |
| `mask`         | `[]`    | Extra selectors to black out, on top of `[data-feedback-mask]` and password inputs.                           |

The widget's own UI is hidden during the capture.

```ts
captureFullPage(options?: { cursor?: boolean; mask?: string[] }): Promise<string>
```

Captures the whole page: the viewport with the page scroller's complete
content in place of its visible part. The scroller is the document or, in app
shells that scroll e.g. `main`, the largest scroll container
(`findPageScroller()`); it is scrolled to the top for the capture and back
afterwards. Always a DOM render; masks apply beyond the viewport too. Pages
longer than 16384 device px are scaled down. Without a scroller it captures
the viewport.

Related:

- `isScreenCaptureSupported()` — whether the browser offers the Screen Capture API.
- `releaseScreenCapture()` — ends a screen share kept open between shots (the
  browser's sharing indicator goes away). The widget calls it on close; call it
  yourself if you used `pixelPerfect` outside the widget.
- `resolveTargetElement(zoneId, cssPath, zones)` — finds the element for a
  `ZoneInfo`: registered zone, then `[data-feedback-zone]`, then the CSS path.
  Returns `undefined` if none is in the page.
- `getCssPath(element)` — a selector path for an element, e.g.
  `main > .card-list > .card:nth-child(3)`; what `ZoneInfo.cssPath` holds.

### Sending

```ts
buildPayload(input: BuildPayloadInput): WebhookPayload
submitWithRetry(payload, webhookUrl, retry?, fetchFn?, secret?): Promise<WebhookResponse>
```

`buildPayload` assembles a [`WebhookPayload`](#webhook-payload) from `type`,
`title`, `description`, `projectId`, `user`, `custom` and optionally `zone`,
`screenshots`, `diagnostics` and `url` (default: the current URL). It adds the
id, browser context and the `Name:`/`Email:`/`Page:` lines.

`submitWithRetry` POSTs the payload as JSON. 5xx, 429 and network errors are
retried (`retry` defaults: `maxRetries: 3`, `baseDelay: 1000`,
`backoffFactor: 2`, `maxDelay: 10000` ms); with `secret` the body is signed
(`X-Feedback-Signature`). It resolves to the response's `ticketId`,
`ticketUrl` (http/https only) and `message`, or `{}`. It throws a
`WebhookError` with `status` and `retryable`: `retryable: false` for a 4xx,
`true` once the retries are used up. It does not use the offline queue.

### Other

- `startAutoDiscovery(root, register, unregister)` — registers every
  `[data-feedback-zone]` element (with `data-feedback-label`, optional
  `data-feedback-meta` JSON) under `root` and keeps watching for changes.
  Returns a stop function. The provider runs it already with
  `autoDiscovery`; use it only for a root it does not cover.
- `getDiagnostics()` — see [Diagnostics](#diagnostics).
- `resolveMessages(locale, overrides?)`, `format(template, vars)`,
  `builtinMessages` — see [Localization](#localization).
- `mountFeedbackWidget(...)` — see [Without React](#without-react).

## Development

```bash
npm run dev            # tsup watch build
npm test               # vitest
npm run typecheck      # tsc --noEmit
npm run build          # bundle to dist/ (deps externalized)
npm run build:vendored # self-contained bundle (modern-screenshot inlined)
npm run storybook      # interactive playground
```

## License

[MIT](./LICENSE) © Denis Graipel
