# 本地街坊名單：畫面端接法（給本機模擬市民組）

程式：`assets/scripts/core/life/LifeLocalResidents.ts`（1228-b d61e4083f 起）。只回答「誰、幾點、在哪」，不畫畫面、不存檔。目前還沒有任何畫面呼叫它。

## 呼叫
`localResidentsAt(query)` → `[{ id, scene, slot, kind, nameKey?, roleKey? }]`

| 輸入 | 意思 |
|---|---|
| `cityId`、`day`、`slot`(1～7)、`seasonsElapsed` | 同一組輸入永遠同結果；同一天挑人順序固定，換時段仍照作息表增減 |
| `vacancies` | 街上還空幾個位子；0 以下回空陣列 |
| `scenes?` | 只要某一條街，如 `['mkt_street']`；不給＝全城 |
| `away?` | 不該出現的 id（街坊與遊歷人物都適用） |
| `hasArt?(id)` | 只管遊歷三人（`zuo-ci`、`hua-tuo`、`yu-ji`）；不給或回 false 就不上街 |

輸出的 `kind` 為 `resident` 時有 `nameKey`／`roleKey`（`life.resident.<id>.name|role`，申請檔 `i18n-requests/local-residents-1228b.json`，併入主翻譯檔後才有字）；`wanderer` 用武將名。`scene` 是 `life-scenes.json` 的場景 id。

## 誰算空位（由畫面端算）
建議：`vacancies = max(0, 此城此時段目標人數 − 街上可見的武將數)`，目標人數用現有 `streetCrowdTarget()`；先放街坊，還不夠再用路人補。
別國諸侯、其麾下與被俘者先用 `cityOutsiderIds()`（`LifeCityPresence`）從武將清單排除，排除後自然多出空位。遊歷三人若已在麾下或被俘，放進 `away`。

## 嚮導阿米同名
街坊 `npc_02`（驛站小信差）與嚮導（`ui.guide.name`）都叫「阿米」。嚮導在同一畫面時傳 `away: new Set(['npc_02'])`；拿不準就一律排除。

## 八種路人大頭對照（建議，畫面端可改）
素材在 `assets/resources/life/street/npc_qheads/<檔名>`。表上沒列的街坊用圓牌字。

| 大頭檔名 | 街坊 |
|---|---|
| `street_peddler` | npc_01 陳伯、npc_12 石大嫂、npc_28 彭豆腐娘、npc_30 顧貨郎、npc_32 蔡小娘 |
| `teahouse_owner` | npc_06 吳掌櫃 |
| `blacksmith` | npc_04 周鐵匠 |
| `scholar` | npc_11 高瘦書生、npc_31 嚴教諭 |
| `apothecary_apprentice` | npc_14 羅藥師（圖是學徒樣，不合就用圓牌字） |
| `yamen_constable` | npc_23 胡更夫、npc_34 鄧老栓 |
| `songstress`、`drunkard` | 名冊裡沒有合適的人；現行 `PasserbyQHead` 也未接 |

## 沒處理的事
- 40 位街坊沒有所屬城，各城共用名冊、各城挑法不同。
- 不定期的 4 位（npc_27、37、39、40）不會被排出來，也沒申請翻譯。
- 只有假引擎測試，沒在真畫面上看過。
