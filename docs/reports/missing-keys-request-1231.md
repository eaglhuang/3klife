# 缺鍵翻譯申請（底 b1f8537bde）

補丁：`docs/patches/i18n-request-missing-keys-1231.patch`（只新增 `i18n-requests/cloud-B-missing-keys-1231.json` 與 `.translations.json`）。繁中是程式現有墊底原句、一字未改；簡中／英／日是草稿、**未複核**。`maxWidth` 取自原句與草稿寬度，**沒依版面實測**。申請檔檢查與 `I18nRequests` 測試通過。

本底上缺鍵 95 個：**申請 49**（出身州介紹 26 排最前、街市 14、英靈卡 6、天命徵兆 3）；另 46 個不申請如下。
前一份報告寫 95（底 2d7be4c1fb）時 `life.mishap` 誤記 7、實為 8；該底多一個學府鍵，本底已無。

## 不申請：已在現有申請檔或補丁（21）
`life.ring.*` 16（life-ring-menu-1226.json）、`life.work.errand.*` 3（PROG-first-year-age-1228b.json）、`ui.rival.ux.ally_hint`（ally-hint-1228b.json）、`ui.season_story.cl63.body`（docs/patches/cl-final-1228b.patch）。

## 不申請：主翻譯檔已有一字不差的鍵、四語齊全（25）
要讓英日看到譯文，需改程式（出身的在 `ui/coreux/OriginPickText.ts`）讓下列左邊改查右邊（還沒做，要的話我出小補丁）。

| 程式現在用 | 改查 |
|---|---|
| `ui.origin.gentry.picker` | `ui.origin.opening.gentry.npc` |
| `ui.origin.gentry.line` | `ui.origin.opening.gentry.find1` |
| `ui.origin.knight-errant.picker` | `ui.origin.opening.knight_errant.npc` |
| `ui.origin.knight-errant.line` | `ui.origin.opening.knight_errant.find1` |
| `ui.origin.merchant.picker` | `ui.origin.opening.merchant.npc` |
| `ui.origin.merchant.line` | `ui.origin.opening.merchant.find1` |
| `ui.origin.healer.picker` | `ui.origin.opening.healer.npc` |
| `ui.origin.healer.line` | `ui.origin.opening.healer.find1` |
| `ui.origin.soldier.picker` | `ui.origin.opening.soldier.npc` |
| `ui.origin.soldier.line` | `ui.origin.opening.soldier.find1` |
| `ui.origin.teacher.picker` | `ui.origin.opening.scholar.npc` |
| `ui.origin.teacher.line` | `ui.origin.opening.scholar.find1` |
| `ui.origin.blacksmith.picker` | `ui.origin.opening.blacksmith.npc` |
| `ui.origin.blacksmith.line` | `ui.origin.opening.blacksmith.find1` |
| `ui.origin.carpenter.picker` | `ui.origin.opening.carpenter.npc` |
| `ui.origin.carpenter.line` | `ui.origin.opening.carpenter.find1` |
| `ui.origin.farmer.picker` | `ui.origin.opening.farmer.npc` |
| `ui.origin.farmer.line` | `ui.origin.opening.farmer.find1` |
| `ui.origin.actor.picker` | `ui.origin.opening.actor.npc` |
| `ui.origin.actor.line` | `ui.origin.opening.actor.find1` |
| `ui.origin.monk.picker` | `ui.origin.opening.monk.npc` |
| `ui.origin.monk.line` | `ui.origin.opening.monk.find1` |
| `ui.origin.fallen-general.picker` | `ui.origin.opening.fallen_general.npc` |
| `ui.origin.fallen-general.line` | `ui.origin.opening.fallen_general.find1` |
| `ui.spirit_card.close` | `common.close` |

申請裡 `糧食`／`鹽`／`騎兵` 三個州特產與現有物品鍵同字，檢查會警告；語境不同（接在「出名的是」之後），仍申請，翻譯組可改併。
