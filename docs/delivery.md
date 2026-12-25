# Data and delivery

[← README](../README.md)

The widget `POST`s one JSON object per feedback to `webhookUrl`.

## Payload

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
  diagnostics: { timestamp; category; level; message }[]; // see below
}
```

The submitter's name/email (from the `user` prop or `mapTo` fields) and the
affected page URL are also appended to `description` as plain lines (`Name: …`,
`Email: …`, `Page: …`), so they show up in ticket text even if your sink only
renders the description. They remain available structured in `user` /
`context.url` too.

`formatters` (`toMarkdown`, `toPlainText`, `toHTML`) turn a payload into ticket
text, e.g. on your server. Import them there from their own entry, which does
not load React:

```ts
import { formatters } from '@denis98/feedback-widget/formatters';
```

## Response

Any 2xx counts as delivered. Answer with JSON to show the user more than a
plain thank-you; every key is optional:

```json
{
  "ticketId": "FB-128",
  "ticketUrl": "https://tickets.example.com/FB-128",
  "message": "We are on it."
}
```

`ticketUrl` must be http(s).

## Retry

5xx, 429 and network errors are retried, other statuses are not. The defaults
of `retry` (all in ms but the counts):

```ts
{ maxRetries: 3, baseDelay: 1000, maxDelay: 10000, backoffFactor: 2, timeout: 30000 }
```

An attempt that gets no answer within `timeout` is aborted and not repeated:
the feedback goes to the [offline queue](#offline-queue), or the error shows
when the queue is off. Raise `timeout` if your webhook is slow with large
screenshots. Sending from the queue waits up to 2 minutes.

**What the submitter sees.** The dialog explains a failed delivery in its own
language (messages `form.errorTooLarge` for a 413, `form.errorRejected` for any
other refusal, `form.errorUnreachable` for the rest) and keeps the draft.
`onError` receives the technical error (`WebhookError` with `status`). An
error thrown by `beforeSend` is shown with its own message.

## Offline queue

When delivery fails for a reason that may pass (offline, network error, no
answer in time, 5xx or 429 after the retries), the payload is stored in
IndexedDB and the dialog says
it will be sent later. The queue is flushed when the browser comes back online,
when the tab becomes visible again and whenever the widget mounts; `onSuccess`
fires then. A 4xx rejection is not queued: the error shows and the draft stays.
Entries expire after 7 days, at most 20 are kept, and two open tabs never send
the same entry at once. A delivery whose response got lost is sent again, so
de-duplicate by `feedbackId` on the receiving side. Turn it off with
`offlineQueue={false}` (e.g. on shared computers).

## Changing the payload

`beforeSend` gets the payload right before it is sent. It may return a new
payload, the same one, or `null` to drop it (the submitter still sees the
thank-you view). It may be async. An error thrown in it is shown like a
delivery error.

## Signature

With `secret`, the header `X-Feedback-Signature` holds the HMAC-SHA256 of the
raw body as lowercase hex. The secret is part of your page, so anyone who can
open the page can read it: it filters out stray requests but does not prove who
sent the feedback. To authenticate submitters, point `webhookUrl` at your own
backend and check its session there. Outside HTTPS and localhost the browser
offers no crypto API and the header is empty.

## Diagnostics

While the provider is mounted it records the last 50 console warnings/errors,
uncaught errors and unhandled rejections, failed requests (`fetch` and XHR with
status ≥ 400 or a network error, failed `<img>`/`<script>` loads) and SPA
navigations. URLs are stored without query string and hash; messages are cut
at 500 characters. When the widget opens, the entries so far are attached as
`payload.diagnostics`; the form shows _Attach technical details (n)_ with
the list, and the submitter can untick it.

Turn it off with `diagnostics={false}`, or filter with
[`beforeSend`](#changing-the-payload):

```tsx
<FeedbackProvider
  webhookUrl="/api/feedback"
  beforeSend={(payload) => ({
    ...payload,
    diagnostics: payload.diagnostics.filter((d) => d.category !== 'console'),
  })}
/>
```

[`getDiagnostics()`](api.md#other) returns the current entries, e.g. for your own
error dialog.
