<!-- doc_id: doc_other_4276 -->
# life-throw-events.json 資料說明（生活圈抓取丟擲，PROG-2-12217）

完整設計見 `docs/遊戲規格文件/系統規格書/生活圈抓取與丟擲相遇事件規格書.md`。本檔只說明 JSON 欄位。所有數值為暫定（`status: provisional`）。

| 欄位 | 說明 |
|---|---|
| `gesture` | 手勢與演出參數：長按毫秒、拖曳門檻、離地偏移、吸附半徑（頭高）、飛行秒數、拋物線高度、落地擠壓、取消邊緣 |
| `grab.blockers` | 不可抓原因與提示 key（`lineKey` 為 null 表示不提示）；`minGrabAge` 最小可抓年齡 |
| `limits` | 每日總數、單人每日、同一對／同區重複衰減、浪漫／單挑／相親上限、年齡與友好門檻、節慶與增益加成、機率上限 |
| `placeZoneByScene` | 場景 id → 地點落點區 id；`plannedScenes` 列出尚未在 `life-scenes.json` 但已登記的場景 |
| `hotspotOverride` | 熱點種類（`water`／`stall`／`open`）→ 落點區，優先於場景對照 |
| `zones[]` | 落點區：`id`、`kind`（person／place）、`priority`（人物區由小到大第一個符合者勝）、`rule`（人物區規則名）、`nameKey` |
| `events[]` | 事件，欄位如下 |

## events[] 欄位

| 欄位 | 說明 |
|---|---|
| `id` / `zone` / `nameKey` | 唯一 id（`<區>.<短名>`）、所屬區、事件名 i18n key |
| `fallback` | true＝該區保底事件（每區恰 1 件，機率視為 1） |
| `chance` / `weight` | 觸發機率；同區候選依權重挑一件再擲機率 |
| `subject` / `target` | 被丟者／落點人物的條件：`g` 性別 m/f、`a0`/`a1` 年齡、`mar` 已婚、`pers` 性格（Loyal/Brave/Wise/Playful）、`force0`/`int0` 武力智力下限、`role`、`inj`（light＝限輕傷） |
| `pair` | 兩人關係：`f0`/`f1` 好感範圍、`rival` 宿敵 |
| `scene` | `slots` 時段、`scenes` 當前場景、`seasons` 季節 |
| `chanceMods` | 機率乘數：`{ if: { pers?, festival? }, mul }` |
| `friendshipSlope` | 機率加上 斜率 × 好感 |
| `cooldownSlots` / `dailyCap` / `seasonCap` | 事件冷卻（時段）、日上限、季上限 |
| `tags` | romance、duel、intel、sworn、shop、reward、penalty、comedy、family、lineage、friendship、school |
| `lines[]` | `{ who: A\|T\|N, key }`，依序冒泡；文字在 `i18n-requests/PROG-2-12217.json` |
| `effects[]` | 效果清單，`t` 為類型：friend、mood、energy、silver、skillxp、intel、duel、match、sworn、trade、buff、stay、gag、friendRand、renown、heal、quest；`match` 有 `p`（擲不中就移除） |

## 讀取層

`assets/scripts/core/life/throw/LifeThrow.ts`：`canGrab`、`classifyDrop`、`resolveThrow(input, ledger, rng)`、`eventChance`、`isEligible`、`LifeThrowLedger`。純函式，不依賴 cc；亂數用呼叫端傳入的 rng（可用 `LifeSeedRng.makeRng(seed)`）。
