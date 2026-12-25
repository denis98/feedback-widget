# Changelog

All notable changes to this project are documented here. This project adheres
to [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added
- A running capture can be left: the bar shows _Cancel_, Escape works too. The
  form opens without the image. New context function `cancelCapture()`.
- The dialog says when a capture failed or covers only part of the page
  (`captureIssue` in the context; messages `form.captureFailed`,
  `form.capturePartial`).
- `retry.timeout` (default 30 s): an attempt the webhook does not answer is
  aborted. The feedback goes to the offline queue, or the error shows.
- `captureScreenshot` and `captureFullPage` accept an abort `signal`;
  `captureFullPage` reports a partial capture through `onPartial`.
- Hover and press feedback for all buttons (shadow DOM only).
- New messages `form.errorTooLarge`, `form.errorRejected`,
  `form.errorUnreachable`, `form.captureScreenshot`, `annotator.scrollHint`.

### Changed
- _Whole page_ on very long pages: instead of shrinking the page until nothing
  can be read, the part around the current scroll position is captured at 1:1
  or better. Images are limited to 16.7 million pixels (the limit of iOS
  Safari), so long pages on high-density screens get a lower scale than before.
- Images much taller than the editor are shown at full width and scroll,
  instead of as a thin strip.
- Missing or invalid input is reported at the field, which gets the focus.
  _Submit_ is no longer disabled while the title is empty. Required fields are
  marked with `*`.
- Delivery errors are shown in the dialog's language and say what to do
  (e.g. remove an image after a 413). `onError` still gets the technical error.
- The dialog's header and buttons stay in view while the form scrolls. On
  phones the dialog fills the screen, with larger controls and 16 px inputs (no
  zoom on focus in iOS).
- The widget's own UI stays visible during a DOM render; it is left out while
  the page is cloned instead of being hidden.
- An image or font of the page that does not load is given up after 5 s
  instead of 30 s.
- While there is no image, the capture button reads _Capture screenshot_
  instead of _＋ Add image_.
- The view for feedback saved for later no longer claims that the user is
  offline: a server that does not answer leads there too.

### Fixed
- The timer never finished while the host app re-rendered the provider with a
  new `mask`, `fields`, `types` or `custom` object (e.g. inline props in a
  component that updates every second).
- A webhook that never answered left the dialog on _Sending…_ for good.
- Marks on a screenshot could no longer be undone after another image had been
  shown.
- A failed capture opened the form without a word.
- Inputs showed no focus indicator.
- Dark theme: error texts and the buttons of the empty image area were hard to
  see. _Continue →_ in the selection bar had too little contrast.

## [0.9.0] - 2026-12-22

### Added
- `locale` accepts regional tags (`de-AT` → `de`), so `navigator.language`
  can be passed directly.
- New messages `form.namePlaceholder` and `form.emailPlaceholder`.
- Entry `@denis98/feedback-widget/formatters`: the formatters without React, for
  use on the server.

### Changed
- _Pixel-perfect_: the browser asks once per page load instead of once per
  feedback. The tab stays shared after the feedback is closed, until the
  checkbox is unticked, sharing is stopped in the browser or the page reloads.
- README shortened to an overview; details moved to `docs/`.
- Of nested zones, the innermost one is selected.

### Fixed
- Next.js App Router: the widget can be imported in server components such as
  `app/layout.tsx` (`"use client"` was missing).
- Touch screens: drawing a region scrolled the page instead. One finger now
  draws, two fingers scroll.
- Narrow screens: the selection bar ran off both edges, with _With timer_ and
  the cancel button out of reach. It now wraps, with larger buttons on touch.
- Screenshots (except _Pixel-perfect_) were shifted by up to 8 px on pages
  whose `body` margin is not the browser default. The edge of a masked element
  could stay readable, and selections were cut off on the right and bottom.
- The `collectContact` inputs were labelled in German in every language; they
  now use `locale` / `messages`.
- Zones from `data-feedback-zone` attributes could not be clicked: in `zone`
  mode nothing happened, in `hybrid` mode the area was dead. They are now
  outlined and selectable like `<FeedbackZone>`.
- Clicking a zone no longer also activates the button or link underneath.
- `user`, `fields` and `types` changed after mounting (e.g. `update({ user })`
  after login) now reach the form; before, inputs stayed empty and closing an
  untouched form asked to discard it.

## [0.8.0] - 2026-12-16

### Added
- _Ganze Seite_ in the selection bar (only when the page scrolls) captures the
  whole page instead of the visible part: the viewport with the page
  scroller's complete content. Finds the scroller itself, also in app shells
  that scroll an inner container rather than the document. Masks apply
  beyond the viewport too. New exports `captureFullPage`, `findPageScroller`;
  new context field `captureFullPage`; new message `selection.fullPage`.

## [0.7.0] - 2026-12-14

### Added
- Timer: _Mit Timer_ in the selection bar and in the empty dropzone counts
  down (page stays usable), then captures the whole viewport without another
  click, so menus and tooltips that close on click can be shown. Escape or
  _Abbrechen_ goes back. With _Pixelgenau_ the share is requested before the
  countdown. New context fields `startTimer`, `cancelCountdown`, `countdown`,
  `timerSeconds`, `setTimerSeconds`; new phase `countdown`; new messages
  `selection.timer*` and `countdown.*`.
- `captureUi` prop (`'simple'` default, `'expert'`): the expert view has a
  3/5/10 s countdown picker and the shortcuts Alt+Shift+S (capture now) and
  Alt+Shift+T (timer), which work without a click. New export `CaptureUi`.
- README: API reference for `useFeedbackContext()` and the exported utilities,
  and screenshots of the flow in an example app.

### Fixed
- Masks no longer black out an opaque element lying on top of a masked field,
  e.g. an open menu over a password input.
- DOM-render screenshots fill the page background over the whole viewport;
  body margins were blank before.

## [0.6.0] - 2026-12-13

### Removed (breaking)
- `zod` dependency. The exports `webhookPayloadSchema`, `webhookResponseSchema`,
  `zoneInfoSchema`, `feedbackContextSchema` and `userInfoSchema` are gone;
  validate payloads on the receiving side with your own schema.
- Deprecated `isOpen` on `useFeedbackContext()` (use `phase`) and on
  `TriggerRenderProps` (it was always `false`).
- `ResolvedConfig` no longer carries `autoDiscovery`, `screenshotCursor`,
  `collectContact` and `locale`; `config.retry` is now the partial user input.

### Added
- Redaction: a _Schwärzen_ tool in the image editor fills areas opaque black.
  Elements with `data-feedback-mask`, password inputs and the new `mask`
  selectors are blacked out automatically in every screenshot (box plus
  overflowing content), in both capture modes.
- Diagnostics: the last 50 console warnings/errors, uncaught errors, failed
  requests and navigations are sent as `payload.diagnostics` (URLs without
  query string). The form shows them with a checkbox to leave them out.
  New props `diagnostics` (default `true`) and `beforeSend`; new exports
  `getDiagnostics` and `DiagnosticEntry`.
- Offline queue: undeliverable feedback (offline, network error, 5xx/429) is
  stored in IndexedDB and sent when the browser is back online, the tab
  becomes visible or the widget mounts again. New prop `offlineQueue`
  (default `true`) and `queued` messages.
- Keyboard and focus: Escape closes the dialog (asking first when input would
  be lost, new `form.discard*` messages) and cancels selection; Tab is kept
  inside the dialog; focus moves into the selection bar and the form and back
  to the trigger afterwards. Thumbnails are buttons (`form.showScreenshot`).
  Cancelling “Weiteres Bild” returns to the form instead of discarding it.
  New context fields `cancelSelection` and `draftDirty`.
- Shadow DOM: the widget renders in a shadow root by default (`shadowDom`).
- Without React: `mountFeedbackWidget(options)` and a script-tag build
  `dist/feedback-widget.global.js` (`FeedbackWidget.mount`, React bundled).
- Custom feedback types: `types` accepts objects `{ id, label?, shortLabel?,
  icon? }` next to the built-in ids, e.g. `{ id: 'question', label: 'Frage' }`.
  The id is sent as `payload.type`; the formatters fall back to it as label.
  New export `FeedbackTypeOption`.
- Custom colours: `colors` (light mode) and `darkColors` (dark mode) override
  `primary`, `onPrimary`, `background`, `text`, `mutedText`, `border` and
  `inputBackground`. The brand colours carry over to dark mode. New export
  `FeedbackColors`; `config.dark` / `config.colors` on the context.
- Upload dropzone: without images the image area is a dropzone (drop or click
  to upload, plus "Bild hochladen" / "Weiteres Bild" buttons); with images a
  "+" tile after the thumbnails opens the file picker. The separate "Bild
  hochladen" link above the thumbnails is gone.
- Add images from other sources to the open form: paste (Ctrl+V / ⌘V), drag &
  drop, or the file picker. They are converted to PNG and downscaled to
  2560 px on the longest edge. New context method `addScreenshot`, messages
  `form.imageHint`, `form.uploadImage`, `form.dropHere`, `form.imageRejected`.

### Changed
- The widget now lives in a shadow root: page CSS no longer reaches it, and
  tests that query `document` for its elements need `shadowDom={false}`.
- `WebhookPayload` has a new `diagnostics` array (empty when off).
- Keyboard focus on the floating button moves into the type buttons instead
  of getting lost when the button is swapped for them.
- Emojis are gone from the widget UI (trigger, selection bar, form, annotator,
  type buttons). Type icons are opt-in via `icon`.
- The feedback dialog (with screenshots enabled) is now wide: the selected
  image is shown large on the left and can be drawn on directly (pen,
  rectangle, colours, undo, clear); thumbnails below switch images; the inputs
  sit on the right. On narrow screens the form moves below the image. The
  separate full-screen annotator and its `annotator.cancel` / `annotator.save`
  messages are removed (breaking for custom `messages`).
- Screenshots no longer ask for screen-share permission by default: they are
  rendered from the DOM in every browser. A **Pixelgenau** checkbox in the
  selection bar (where the Screen Capture API exists) opts into the exact
  capture; the share is kept for further images and stopped when the feedback
  is sent or closed. New exports `isScreenCaptureSupported` and
  `releaseScreenCapture`; new context fields `pixelPerfect`/`setPixelPerfect`.
- DOM screenshot fallback is ~5× faster on large pages: content fully outside
  the viewport is no longer cloned (offscreen boxes keep their size, so the
  visible result is unchanged).
- Webhook responses are read field by field: invalid fields are dropped
  individually, and `ticketUrl` is only accepted as an `http(s)` URL.

### Fixed
- The feedback dialog now follows `theme="auto"` (it stayed light before).
- Active tool and type buttons kept a broken background after being
  deselected (shorthand/longhand style mix).
- The "capturing…" bar no longer ends up in the screenshot.

## [0.5.1] - 2026-10-04

### Fixed
- DOM-render screenshot fallback (Safari/Firefox, or Screen Capture denied) now
  keeps the scroll offsets of nested scroll containers and the document, so the
  image matches what is on screen. `fixed`/`sticky` children are not shifted.

## [0.5.0] - 2026-06-08

### Added
- Name and email of the submitter (from the `user` prop or `mapTo` fields) are
  appended to the description as plain lines, like the page URL.

## [0.4.0] - 2026-06-08

### Added
- `hidden` on form fields: a field with a `defaultValue` is submitted
  (`mapTo` → `payload.user`, else `payload.custom`) but renders no input and
  skips validation.

## [0.3.0] - 2026-06-08

### Added
- The floating trigger expands on hover into one button per feedback type;
  picking one preselects that type.
- i18n: typed `Messages` dictionary with built-in `en`/`de` packs, a `messages`
  override prop (deep-merged), and the `resolveMessages` / `format` helpers.
- `showType` / `showUrl` hide the type selector and page URL in the form (the
  data is still sent).

## [0.2.0] - 2026-06-08

### Added
- The affected page URL is captured when the widget opens (robust to SPA
  navigation), shown in the form, appended to the description and kept in
  `context.url`.
- Pixel-perfect screenshots via the Screen Capture API, cropped to the
  selected element or a freely drawn region (`computeCropRect`).
- Free region selection (rubber-band drag) in addition to single-element clicks
  (`RegionSelector`).
- In-browser screenshot annotation (freehand pen + rectangle, colors, undo/clear)
  via `ScreenshotAnnotator`.
- Multiple screenshots per submission with an in-form gallery and "Weiteres Bild"
  (add another) flow that survives SPA navigation.
- Flexible form schema (`fields`) so each app can collect custom data; values map
  to `payload.user` (`mapTo`) or `payload.custom`. `collectContact` sugar for
  name/email.
- "Ohne Screenshot" option to submit text-only feedback.
- Click suppression during selection so picking an element/region does not
  activate the underlying page.

### Changed
- Default build externalizes `zod` and `modern-screenshot`; a self-contained
  build is available via `npm run build:vendored`.
- **zod 4 support**: widget now works with both zod 3 and 4
  (`"zod": "^3.23.8 || ^4.0.0"`); `z.record` calls use the two-argument form.
- `publishConfig.provenance` removed so local `npm publish` works; enable
  provenance in the CI release workflow instead (`npm publish --provenance`).

## [0.1.0]

- Initial widget: feedback modal, zone/pixel/hybrid selection, webhook delivery
  with retry, formatters, and Zod-validated payload schema.
