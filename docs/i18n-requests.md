# i18n translation requests

Feature PRs and task cards do **not** edit the four locale files or the shards. They add a request file; the translation manager turns it into shard entries (all four locales) and regenerates the projection (`node tools_node/i18n-shards.js --write`).

## File

`i18n-requests/<task-card-or-PR>.json`, one per task card or PR. Files starting with `_` are ignored. Schema: `i18n-requests/i18n-request.schema.json`. Validator: `node tools_node/i18n-requests-check.js` (also runs in CI via `tests/I18nRequests.test.ts`).

| Field | Meaning |
|---|---|
| `key` | Globally unique. Must not exist in any locale file, shard, part or other request. Format `screen.part.name`. |
| `zhTW` | Traditional Chinese source text. `{0}` `{1}` placeholders allowed. |
| `screen` | Screen/system showing the text; also the intended shard name. |
| `maxWidth` | Width budget in full-width cells (CJK = 1, ASCII = 0.5, `{0}` = 1). zhTW must fit; every translation must fit the same budget. |
| `note` | Tone and usage for the translators. |

## Example

```json
{
  "task": "PROG-2-12156",
  "requests": [
    {
      "key": "scout.panel.retryButton",
      "zhTW": "再偵察一次",
      "screen": "scout",
      "maxWidth": 8,
      "note": "Button label on the scout panel; short imperative, no punctuation."
    }
  ]
}
```

## Rules

1. Look for an existing key first (`common.*` shard for generic words such as confirm/cancel/stamina). If one exists, use it; do not request a duplicate.
2. CI errors: bad shape, malformed or already-existing key, key requested twice, zhTW wider than `maxWidth`.
3. CI warning: your zhTW is identical to an existing key's zhTW (or to another pending request) - reuse that key.

## Common words (`common.*`)

Generic words live in the `common` shard (`i18n-src/common.<locale>.json`): `common.confirm`, `common.ok`, `common.cancel`, `common.close`, `common.back`, `common.save`, `common.next`, `common.done`, `common.reset`, `common.vitality`. Use these keys in new UI; do not request a new key for a generic word. Older per-screen duplicates (`ui.close`, `*.close`...) keep working and are folded into `common.*` in later batches. `node tools_node/i18n-dup-zhtw-check.js` (run by `tests/I18nDupZhTw.test.ts`) warns when a new key's zhTW equals an existing key's zhTW (set `I18N_BASE_REF` to change the base, default `origin/master`).
