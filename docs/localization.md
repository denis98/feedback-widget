# Localization

[← README](../README.md)

Two message packs ship built in: `en` (default) and `de`. Pick one with `locale`.
Regional tags use their language (`de-AT` → `de`) and unknown languages fall
back to English, so `locale={navigator.language}` follows the browser:

```tsx
<FeedbackProvider webhookUrl="/api/feedback" locale={navigator.language}>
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

```tsx
import { type Messages, type DeepPartial } from '@denis98/feedback-widget';

const fr: DeepPartial<Messages> = { trigger: { open: 'Retour' }, form: { submit: 'Envoyer' } };

<FeedbackProvider webhookUrl="/api/feedback" messages={fr} />;
```

Strings you leave out stay in the `locale` pack's language. Type the object as
`Messages` instead of `DeepPartial<Messages>` to have TypeScript report missing
ones. All keys with comments are in [`src/i18n.ts`](../src/i18n.ts).

Not covered by `messages`, because you set them yourself: labels of your own
[types](configuration.md#feedback-types), [fields](configuration.md#form-fields)
and [zones](configuration.md#zones). The output of `formatters` and the errors
passed to `onError` (e.g. `Webhook returned 500`) are always English; what the
dialog shows instead comes from `form.errorTooLarge`, `form.errorRejected` and
`form.errorUnreachable`.
