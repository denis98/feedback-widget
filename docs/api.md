# API reference

[← README](../README.md)

For your own trigger or UI, and for code that sends or captures outside the
widget. Everything here is exported from the package root.

## useFeedbackContext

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
| `cancelCapture()`                           | Stops waiting for a running capture and opens the form without its image. Does nothing outside `'capturing'`.                                                                                                                                                |
| `captureIssue`                              | `'failed'` when the last capture produced no image, `'partial'` when the page was too long for one image (see `captureFullPage` below), otherwise `null`. The dialog shows a line for either.                                                                |
| `startTimer()`                              | Counts down `timerSeconds`, then captures the whole viewport. Call it from a click: with `pixelPerfect` the screen share is asked for first.                                                                                                                 |
| `cancelCountdown()`                         | Stops the countdown and goes back to where it started.                                                                                                                                                                                                       |
| `countdown`                                 | Seconds left; `0` when no countdown runs.                                                                                                                                                                                                                    |
| `timerSeconds`, `setTimerSeconds(s)`        | Countdown length.                                                                                                                                                                                                                                            |
| `pixelPerfect`, `setPixelPerfect(on)`       | Capture with the Screen Capture API instead of the DOM render (see [Screenshots](screenshots.md)).                                                                                                                                                           |
| `closeWidget()`                             | Closes and throws the draft away, without asking.                                                                                                                                                                                                            |
| `draftDirty`                                | `true` when closing would lose text or images; ask before `closeWidget()`.                                                                                                                                                                                   |
| `draftType` / `setDraftType`                | Selected feedback type id.                                                                                                                                                                                                                                   |
| `draftTitle` / `setDraftTitle`              | Title field.                                                                                                                                                                                                                                                 |
| `draftDescription` / `setDraftDescription`  | Description field.                                                                                                                                                                                                                                           |
| `fieldValues`, `setFieldValue(name, value)` | Values of the [form fields](configuration.md#form-fields), keyed by `name`.                                                                                                                                                                                  |
| `screenshots`                               | Collected images as PNG data URLs.                                                                                                                                                                                                                           |
| `addScreenshot(dataUrl)`                    | Appends an image.                                                                                                                                                                                                                                            |
| `updateScreenshotAt(i, dataUrl)`            | Replaces an image (e.g. after editing).                                                                                                                                                                                                                      |
| `removeScreenshotAt(i)`                     | Removes an image.                                                                                                                                                                                                                                            |
| `selectedZone`, `setSelectedZone(z)`        | Zone the feedback is about, or `null`.                                                                                                                                                                                                                       |
| `pageUrl`                                   | Page URL taken when the widget opened; survives SPA navigation.                                                                                                                                                                                              |
| `diagnostics`                               | Diagnostic entries taken when the widget opened (see [Diagnostics](delivery.md#diagnostics)).                                                                                                                                                                |
| `zones`                                     | `Map` of registered zones by id.                                                                                                                                                                                                                             |
| `registerZone(zone)`, `unregisterZone(id)`  | What `<FeedbackZone>` and auto-discovery use; register zones by hand only for elements neither covers.                                                                                                                                                       |
| `config`                                    | The provider's props with defaults applied.                                                                                                                                                                                                                  |

The draft lives in the provider, so it survives the dialog closing for a
capture and navigation between captures.

## Screenshots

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
| `signal`       | –       | Abort it to give up the capture: it rejects before its next DOM render (a running render is not interrupted). |

The widget's own UI is not in the image. During a DOM render it stays on
screen; for `pixelPerfect` it is hidden for the moment of the frame. An image
or font of the page that does not load within 5 s is left out.

```ts
captureFullPage(options?: {
  cursor?: boolean;
  mask?: string[];
  signal?: AbortSignal;
  onPartial?: () => void;
}): Promise<string>
```

Captures the whole page: the viewport with the page scroller's complete
content in place of its visible part. The scroller is the document or, in app
shells that scroll e.g. `main`, the largest scroll container
(`findPageScroller()`); it is scrolled to the top for the capture and back
afterwards. Always a DOM render; masks apply beyond the viewport too. Without
a scroller it captures the viewport.

One image holds at most 16.7 million pixels and 16384 px per edge (what
browsers accept, iOS Safari being the strictest). A page that fits is scaled
between the device pixel ratio and 1:1. A longer one is not shrunk further:
the part around the current scroll position is captured, about 13000 CSS px
at a width of 1280, and `onPartial` is called.

Related:

- `isScreenCaptureSupported()` — whether the browser offers the Screen Capture API.
- `releaseScreenCapture()` — ends a screen share kept open between shots (the
  browser's sharing indicator goes away). The widget calls it when _Pixel-perfect_ is
  unticked and on unmount; call it yourself to end the share earlier or if you
  used `pixelPerfect` outside the widget.
- `resolveTargetElement(zoneId, cssPath, zones)` — finds the element for a
  `ZoneInfo`: registered zone, then `[data-feedback-zone]`, then the CSS path.
  Returns `undefined` if none is in the page.
- `getCssPath(element)` — a selector path for an element, e.g.
  `main > .card-list > .card:nth-child(3)`; what `ZoneInfo.cssPath` holds.

## Sending

```ts
buildPayload(input: BuildPayloadInput): WebhookPayload
submitWithRetry(payload, webhookUrl, retry?, fetchFn?, secret?): Promise<WebhookResponse>
```

`buildPayload` assembles a [`WebhookPayload`](delivery.md#payload) from `type`,
`title`, `description`, `projectId`, `user`, `custom` and optionally `zone`,
`screenshots`, `diagnostics` and `url` (default: the current URL). It adds the
id and browser context. (The `Name:`/`Email:`/`Page:` lines in the description
come from the form, not from here.)

`submitWithRetry` POSTs the payload as JSON. 5xx, 429 and network errors are
retried (`retry` defaults: `maxRetries: 3`, `baseDelay: 1000`,
`backoffFactor: 2`, `maxDelay: 10000`, `timeout: 30000` ms); with `secret` the
body is signed (`X-Feedback-Signature`). It resolves to the response's
`ticketId`, `ticketUrl` (http/https only) and `message`, or `{}`. It throws a
`WebhookError` with `status` and `retryable`: `retryable: false` for a 4xx,
`true` once the retries are used up or an attempt got no answer within
`timeout` (that attempt is aborted and not repeated). It does not use the
offline queue. A custom `fetchFn` receives the abort `signal` in its init.

## Other

- `startAutoDiscovery(root, register, unregister)` — registers every
  `[data-feedback-zone]` element (with `data-feedback-label`, optional
  `data-feedback-meta` JSON) under `root` and keeps watching for changes.
  Returns a stop function. The provider runs it already with
  `autoDiscovery`; use it only for a root it does not cover.
- `getDiagnostics()` — see [Diagnostics](delivery.md#diagnostics).
- `resolveMessages(locale, overrides?)`, `format(template, vars)`,
  `builtinMessages` — see [Localization](localization.md).
- `mountFeedbackWidget(...)` — see [Without React](../README.md#without-react).
