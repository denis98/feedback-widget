# Configuration

[← README](../README.md)

## All options

Every option is a prop of `<FeedbackProvider>` and, under the same name, an
option of `mountFeedbackWidget()` / `FeedbackWidget.mount()`. Only `webhookUrl`
is required.

### Content of the form

| Prop             | Default                         | Purpose                                                                          |
| ---------------- | ------------------------------- | -------------------------------------------------------------------------------- |
| `types`          | `['bug', 'feature', 'general']` | Offered types, the first is preselected — see [Feedback types](#feedback-types). |
| `collectContact` | `false`                         | Optional name and email inputs, prefilled from `user`.                           |
| `fields`         | `[]`                            | Your own inputs — see [Form fields](#form-fields).                               |
| `showType`       | `true`                          | Show the type selector in the form.                                              |
| `showUrl`        | `true`                          | Show the page URL in the form. It is sent either way.                            |

### Selection and screenshots

| Prop               | Default    | Purpose                                                                                       |
| ------------------ | ---------- | --------------------------------------------------------------------------------------------- |
| `selectionMode`    | `'hybrid'` | What can be selected on the page — see [Selection modes](#selection-modes).                   |
| `autoDiscovery`    | `true`     | Treat elements with `data-feedback-zone` as [zones](#zones).                                  |
| `screenshot`       | `false`    | Enable screenshots, drawing and image upload.                                                 |
| `captureUi`        | `'simple'` | `'expert'`: shortcuts and countdown length — see [Timer](screenshots.md#timer).               |
| `mask`             | `[]`       | Selectors to black out, on top of the automatic ones — see [Masking](screenshots.md#masking). |
| `screenshotCursor` | `false`    | Include the mouse cursor ([_Pixel-perfect_](screenshots.md#how-images-are-captured) only).    |

### Look and language

| Prop         | Default          | Purpose                                                                                                 |
| ------------ | ---------------- | ------------------------------------------------------------------------------------------------------- |
| `locale`     | `'en'`           | Built-in texts: `'en'` or `'de'`; `navigator.language` works too — see [Localization](localization.md). |
| `messages`   | —                | Override any text, or add a language.                                                                   |
| `position`   | `'bottom-right'` | Corner of the floating button; also `'bottom-left'`, `'top-right'`, `'top-left'`.                       |
| `theme`      | `'auto'`         | `'light'`, `'dark'` or follow the system — see [Colours](#colours-and-theme).                           |
| `colors`     | —                | Light-mode colours.                                                                                     |
| `darkColors` | —                | Dark-mode colours.                                                                                      |
| `trigger`    | floating button  | Render function for your own button, or `null` for none — see [Own trigger](#own-trigger).              |
| `shadowDom`  | `true`           | Isolate the widget from the page's CSS — see [Styling isolation](#styling-isolation).                   |

### Data and delivery

| Prop           | Default                        | Purpose                                                                                               |
| -------------- | ------------------------------ | ----------------------------------------------------------------------------------------------------- |
| `webhookUrl`   | —                              | Where the payload is `POST`ed (**required**).                                                         |
| `projectId`    | `'default'`                    | Sent as `payload.projectId`.                                                                          |
| `user`         | `null`                         | Known submitter `{ id?, email?, name? }`, sent as `payload.user`. May be set later, e.g. after login. |
| `custom`       | `{}`                           | Extra data, sent as `payload.custom`.                                                                 |
| `diagnostics`  | `true`                         | Attach recent errors and failed requests — see [Diagnostics](delivery.md#diagnostics).                |
| `beforeSend`   | —                              | Change or drop the payload — see [beforeSend](delivery.md#changing-the-payload).                      |
| `retry`        | 3 retries, exponential backoff | `{ maxRetries, baseDelay, maxDelay, backoffFactor, timeout }` — see [Retry](delivery.md#retry).       |
| `offlineQueue` | `true`                         | Keep undeliverable feedback and send it later — see [Offline queue](delivery.md#offline-queue).       |
| `secret`       | —                              | Sign the body — see [Signature](delivery.md#signature) for what this does and does not prove.         |
| `onSuccess`    | —                              | Called with the webhook's response, also when a queued feedback is delivered later.                   |
| `onError`      | —                              | Called with the error when delivery finally fails. Not called when the feedback is queued.            |

## Selection modes

| Mode     | What the user can select                                                                 |
| -------- | ---------------------------------------------------------------------------------------- |
| `hybrid` | A [zone](#zones) by clicking it, any other element by clicking, or a drawn region.       |
| `pixel`  | Any element by clicking, or a drawn region. Zones are ignored.                           |
| `region` | A drawn region only.                                                                     |
| `zone`   | Zones only. The page around them stays usable.                                           |
| `none`   | Nothing: the form opens directly. With `screenshot`, the visible page is captured first. |

In every mode but `none` the selection bar also offers to go on without
selecting anything. With `screenshot` those are **Whole screen**, **Whole page**
(when the page scrolls), **Without screenshot** and the
[timer](screenshots.md#timer).

## Zones

A zone is a named part of the page. The feedback then says “Invoice table”
instead of a CSS path, and `meta` travels along in `payload.zone`. In React:

```tsx
import { FeedbackZone } from '@denis98/feedback-widget';

<FeedbackZone id="invoices" label="Invoice table" meta={{ team: 'billing' }}>
  <InvoiceTable />
</FeedbackZone>;
```

In plain HTML, or to avoid the extra `<div>`, use attributes. `autoDiscovery`
finds them, also when they are added later:

```html
<section
  data-feedback-zone="invoices"
  data-feedback-label="Invoice table"
  data-feedback-meta='{"team":"billing"}'
>
  …
</section>
```

Both the id and the label are required; ids must be unique on the page. Of
nested zones, the innermost one is selected.

## Feedback types

`types` sets which types are offered and in which order; the first is
preselected. Use the built-in ids (`bug`, `feature`, `general`, labelled by the
locale) and/or your own:

```tsx
<FeedbackProvider
  webhookUrl="/api/feedback"
  types={[
    'bug',
    { id: 'question', label: 'Billing question', shortLabel: 'Question' },
    { id: 'data', label: 'Wrong data', icon: '⚠' },
  ]}
/>
```

`label` is shown in the form, `shortLabel` on the floating trigger (defaults to
`label`), `icon` before both (default: none). The `id` is sent as
`payload.type`. Pass an object with a built-in id to relabel it.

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
    { name: 'email', label: 'Email', type: 'email', mapTo: 'email' },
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
  { name: 'email', label: 'Email', type: 'email', mapTo: 'email', hidden: true, defaultValue: user.email },
  { name: 'plan', label: 'Plan', hidden: true, defaultValue: user.plan },
]}
```

(For just the user's identity, the `user` prop already lands in `payload.user`
with no fields at all.)

| Field option   | Default  | Purpose                                                                      |
| -------------- | -------- | ---------------------------------------------------------------------------- |
| `name`         | —        | Key in the payload (required).                                               |
| `label`        | —        | Label of the input (required).                                               |
| `type`         | `'text'` | `'text'`, `'email'` (checked on submit), `'textarea'` or `'select'`.         |
| `options`      | —        | `{ value, label }[]` for `'select'`.                                         |
| `required`     | `false`  | Must be filled in before submitting.                                         |
| `placeholder`  | —        | Placeholder of the input.                                                    |
| `defaultValue` | —        | Prefilled value. Applies until the user edits the field, also if it changes. |
| `mapTo`        | —        | `'name'`, `'email'` or `'id'`: goes to `payload.user` instead of `custom`.   |
| `hidden`       | `false`  | Send `defaultValue` without showing an input.                                |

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

## Own trigger

Pass a render function to replace the floating button:

```tsx
<FeedbackProvider
  webhookUrl="/api/feedback"
  trigger={({ open }) => <button onClick={open}>Report a problem</button>}
/>
```

Or pass `trigger={null}` and open the widget from anywhere with
[`useFeedbackContext()`](api.md#usefeedbackcontext), or with `widget.open()`
when you use it [without React](../README.md#without-react).

## Styling isolation

The widget renders into a shadow root on a host element at the end of
`<body>` (`[data-feedback-host]`), so global rules like `button { … }` or
resets do not reach it. Its styles are applied through a constructable
stylesheet, which a strict CSP allows. Pass `shadowDom={false}` to render into
the page instead, e.g. to style it from outside or in tests that query
`document` directly. The widget's hover and press feedback for buttons lives
in that stylesheet, so without the shadow root it is up to your CSS.
