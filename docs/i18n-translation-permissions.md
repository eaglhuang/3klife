# i18n translation permissions


See also docs/i18n-requests.md.

Policy table: `docs/i18n-translation-policy.json` (managers by actor id or branch prefix, protected paths, severities). Nothing is hard-coded in the checker `tools_node/i18n-permission-check.js`, which runs in CI through `tests/I18nPermission.test.ts` (the Unit Tests workflow fetches `origin/master` for the comparison).

| Change by a non-manager | Result |
|---|---|
| Edits a translation shard (`i18n-src/*.json`) | warning |
| Edits a shard-owned (migrated) key in a projected big file | error (blocks the PR) |
| Edits an unmigrated key in a big file | allowed for now (`unmigratedKeyChangedInProjectionByNonManager`; set to `error` once every key is sharded) |

Managers (list set by the PM in `translationManagers.actors`, or branches named `i18n-translation/...`) may change shards and regenerate the projection (`node tools_node/i18n-shards.js --write`). Everyone else files a request (`i18n-requests/*.json`).
