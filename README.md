# @denis98/feedback-widget

[![npm version](https://img.shields.io/npm/v/@denis98/feedback-widget.svg)](https://www.npmjs.com/package/@denis98/feedback-widget)
[![CI](https://github.com/denis98/feedback-widget/actions/workflows/ci.yml/badge.svg)](https://github.com/denis98/feedback-widget/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](./LICENSE)

Lightweight, open-source feedback widget for React. Users report bugs, request
features, or leave general feedback — optionally with **screenshots** (full
page, a clicked element, or a freely drawn region) that they **draw on** right
in the dialog. Submissions are delivered to any webhook (e.g. a ticket system).
Types, fields, texts and colours are configurable.

- 🎯 **Point at the problem** — click an element, draw a region, or pick a named zone.
- 🖼 **Screenshots without permission prompts** — visible part, whole page, or with
  a timer for menus that close on click; draw on them, or add your own images.
- 🕶 **Private by default** — passwords and everything you mark are blacked out
  before the image reaches the dialog.
- 🩺 **Diagnostics** — recent console errors and failed requests, which the user
  can untick.
- 📴 **Reliable delivery** — to any webhook, with retry and an offline queue.
- 🎨 **Yours** — types, fields, texts, language and colours.
- ⌨️ **Accessible and isolated** — fully usable by keyboard, rendered in a shadow
  root; works with or without React.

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
    <FeedbackProvider webhookUrl="/api/feedback" screenshot>
      <YourApp />
    </FeedbackProvider>
  );
}
```

That renders the floating button and everything behind it. `/api/feedback`
receives a JSON `POST` per feedback ([payload](docs/delivery.md#payload)).

A few options you are likely to want next:

```tsx
<FeedbackProvider
  webhookUrl="/api/feedback"
  screenshot
  locale={navigator.language} // English or German
  user={{ id: '42', email: 'ada@example.com', name: 'Ada' }} // known submitter
  collectContact // optional name + email inputs
  colors={{ primary: '#0f766e' }}
  mask={['.iban']} // black out in every screenshot
>
```

### Next.js

`FeedbackProvider` can go straight into a server component such as
`app/layout.tsx`. Options that are functions (`beforeSend`, `onSuccess`,
`trigger`, …) cannot be passed from there: put the provider into your own
`'use client'` component then.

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

Or with a `<script>` tag, React included (~80 KB gzipped):

```html
<script src="https://unpkg.com/@denis98/feedback-widget/dist/feedback-widget.global.js"></script>
<script>
  FeedbackWidget.mount({ webhookUrl: '/api/feedback', screenshot: true });
</script>
```

The instance has `open()`, `close()`, `update(options)` and `destroy()`.

## Documentation

| Page                                   | What is in it                                                      |
| -------------------------------------- | ------------------------------------------------------------------ |
| [Configuration](docs/configuration.md) | Every option; selection modes, zones, types, form fields, colours  |
| [Localization](docs/localization.md)   | Languages and changing texts                                       |
| [Screenshots](docs/screenshots.md)     | How images are captured, timer, editing, masking sensitive content |
| [Data and delivery](docs/delivery.md)  | Payload, response, retry, offline queue, signature, diagnostics    |
| [API reference](docs/api.md)           | `useFeedbackContext()` and exported functions for your own UI      |
| [Changelog](CHANGELOG.md)              | What changed in each version                                       |

## How it works

1. **Trigger** — hovering the floating button shows one button per feedback
   type; clicking one starts the report with that type preselected.

   ![Invoice app with the floating Feedback button, hovered: Bug, Feature, General](docs/images/01-trigger.png)

2. **Selection** — the user drags a region or clicks an element (see
   [Selection modes](docs/configuration.md#selection-modes)). The bar at the bottom also offers
   _Whole screen_ (the visible part), _Whole page_ (the whole page with
   everything scrolled out of view; only shown when the page scrolls),
   _Without screenshot_, _With timer_ (see [Timer](docs/screenshots.md#timer)) and the _Pixel-perfect_
   checkbox. On touch screens one finger draws the region, two fingers scroll.

   ![A region dragged over three table columns; the bar below offers Whole screen, Without screenshot and With timer](docs/images/02-selection.png)

3. **Dialog** — with `screenshot` on, the dialog is wide: the current image on
   the left, drawable, with the thumbnails and a “+” tile below; the inputs on
   the right. Without an image the left side is a dropzone. On narrow screens
   the inputs move below the image. With `screenshot` off it is a compact form.

   ![Dialog with the captured region, a red box drawn around “NaN €”, and title and description filled in](docs/images/03-dialog.png)

4. **Submit** — the payload goes to `webhookUrl`; a returned ticket id/link is
   shown in the thank-you view.

   ![Thank-you view linking ticket #FB-128](docs/images/04-thanks.png)

### Keyboard

Tab reaches the floating button and moves straight into the type buttons; Enter
starts. During selection, focus sits on _Whole screen_ and Escape cancels (back
to the form if a draft exists); during the timer countdown Escape stops it,
during a capture it skips the image. In the dialog the title field has focus
(on small screens the dialog itself, so the image stays in view), Tab stays
inside, and Escape closes — after asking, when text or images would be lost.
Submitting with a required field empty moves focus to it and says what is
missing. On close, focus returns to where it was.

## Development

See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](./LICENSE) © Denis Graipel
