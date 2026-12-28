# 每季好感淨增加上限 20：盤點（只讀）

底：fe7aeec738＋r3＋dc-21。只讀碼，沒實跑遊戲。

## 先要裁：「好感」有兩本帳
| 帳 | 內容 | 單一入口 |
|---|---|---|
| 甲 友誼（-100～100） | 聊天、戰鬥、政務、任務、奇遇、書信 | `FriendshipService.add`（`FriendshipService.ts:71`）|
| 乙 情意（0～100） | 送作品、俘虜送禮、提親被拒、爭風吃醋 | `GameSession.giftFemale`（`GameSession.ts:3639`）|

傭兵好感（`mercenaries[].affection`）是第三個小帳；武將彼此的友誼（`addPair`）不是玩家關係。**建議**：上限套甲、乙，各自算或合併算請裁；傭兵與彼此友誼不套。
**可以只夾兩處**：甲在 `FriendshipService.add`、乙在 `giftFemale`，所有來源都經過。讀檔走 `loadSnapshot`，不受影響。

## ① 加分來源
### 甲（經 `add`）
| 來源 | 位置 | 每次加 |
|---|---|---|
| 友誼行為表（下列各類） | `FriendshipActionEngine.ts:126`；表 `friendship-action-weights.json` | 見下；另有性格倍率最高 ×1.5 |
| － 聊天選項 | 同上 | +3（每季各 3 次）|
| － 戰鬥 | `GameSession.ts:9222` 等 | 主將 +8、出戰 +3（季 2）、勝 +5、救援 +6 |
| － 政務／任務 | `GameSession.ts:9137` | +4～+8 |
| － 賞賜／裝備／人事／使節／緣分 | 3856 等 | +2～+10（晉升 +10）|
| － 閒置提案／街頭互動／搭話 | LifeProtoScene 等 | +1～+5（季 2～3 次）|
| 第一年聊三次補 1 | `GameSession.ts:9172` | +1（一次性）|
| 偶遇／街頭事件／路人委託 | `LifeEncounterSettlement.ts:41`、`GameSession.ts:10107` | 偶遇 +2～+3、事件 +1～+3、委託 +1～+5 |
| 獎勵框架 `friendship` | `ServiceLoader.ts:680`；`reward-config.json` | +1、+2 |
| 獎勵框架 `insight` 後續 | `ServiceLoader.ts:656` | +2 |

### 乙（經 `giftFemale`）
| 來源 | 位置 | 每次加 |
|---|---|---|
| 送作品 | `giftLifeWork`（`GameSession.ts` 3660 一帶） | 品質 2／4／7／12，喜好 ×2、嗜好 ×2（最高 48），另有翻新加成 |
| 俘虜送禮 | `GameSession.ts` `giftPrisoner` | +10（花 200）|
| 爭風吃醋 | `LobbyScene.ts:5672` | A +5、B +10 |

### 劇情一次性（請裁例外；單次都沒超過 20，但和日常相加會撞上限）
| 來源 | 加 | 位置 |
|---|---|---|
| 第一年街頭初見 | +10 | `FirstYearMeet.ts:39`、`FirstYearMeetPage.ts:28` |
| 第二年四季來信 | +8、+8、+8、+6（每封 2～5 人）| `Year2LetterDesk.ts:109` |
| 頓悟首次 | +10 | `ServiceLoader.ts:656`、`BUNDLE_INSIGHT_FIRST` |
| 年度排名道賀 | +5（每年）| `AnnualRankingCongratulation.ts:110` |

建議：初見、來信、頓悟首次列例外（不受限、也不占額度）。
**單次就可能超過 20 的只有「送作品」**（喜好品質高時 28～48）：會被砍掉一部分，請裁是否提示後仍可送。

## ② 要不要存檔欄位：要
推不出來：`friendshipActionLog` 只記各行為次數（沒有實際加到幾分），偶遇、來信、送禮、獎勵都不在裡面。
欄位（同 `lifeStreetDay` 型）：`friendshipSeason?: { season: number; net: Record<武將id, number> }`（兩本帳若分開算，乙的 key 前面加 `affection:`）。
舊檔沒欄位＝本季淨額 0。要同步登記：改名清單、sync06 白名單、`NOT_SENT_TO_V64`。
不存的後果：重開就歸零，每重開一次可再加 20。
**未經同意沒有加欄位。**

## 已先寫好（不碰存檔、尚未接線）
`docs/patches/dc-23-season-friendship-calc.patch`：`core/systems/SeasonFriendshipCap.ts`（淨額算法寫在檔頭）＋測試（剛好 20、扣分讓出空間、跨季歸零）＋`i18n-requests/season-friendship-cap.json` 兩句。
送禮已滿：建議先提示、不扣禮物（`isSeasonFriendshipFull` 供接線用）。

---

## 補查：上限 20 的連帶影響（只讀）
前提：依建議甲乙合併、只套玩家對武將；武將彼此（`addPair`／`pairAffinity`）不套。**沒有找到會卡死的項目（無紅）。**

### ① 俘虜送禮（只限待處置的女俘虜）
- 勸降成功率吃乙（情意）：每點 +0.3 個百分點，一次送禮 +10 ＝ +3，最多 +30（`GiftAffection.ts:28`、`PrisonerGift.ts:23`）。沒有好感門檻。
- 現在：同一回合可送到滿（10 次、2000 金）。上限後：每季 2 次（+6），吃滿要 5 季。
- 期限：沒找到待處置俘虜換季自動處理或過期的程式，所以不會來不及。
- 🟡 最快勸降變慢。若要保留原手感，最小例外是「俘虜送禮不受限」（要花金、對象限俘虜）。關押後招降靠探望次數，不受影響。

### ② 好感門檻：從 0 起最快季數
上限後＝⌈門檻／20⌉（不算例外的一次性加分）。現在：乙同一季可到 100；甲各行為每季正分合計 183（理論值，未實玩）。

| 門檻 | 用在哪 | 帳 | 上限後最快 |
|---|---|---|---|
| 1／20 | 開蒙師父等級（需 2 級＝20）、熟人、忠誠 +1、解鎖對話 | 甲 | 1 季 |
| 30／40 | 同袍加成 30、廳堂閒話 30、私塾 40 | 甲 | 2 季 |
| 50 | 緣分提示 | 甲 | 3 季 |
| 60 | 忠誠 +3、解鎖事件、絕招透露 | 甲 | 3 季 |
| 80 | 忠誠 +4、結義兄弟效果、知己（尋人）、絕招明示 | 甲 | 4 季 |
| 90 | 絕招拜師 | 甲 | 5 季 |
| 60 | 結義盟約（兩兩） | 彼此 | 不受影響 |
| 70 | 生活圈知己→結親（功能旗標關） | 彼此 | 不受影響 |
| 40／70 | 街頭護送／招呼 | 彼此 | 不受影響 |

- **更正**：提親（結緣納配偶）有硬門檻情意 70（`family-config.json` `bondAffinityToMarry`），先前寫「沒有硬門檻」是錯的。見下方。
- `life-bond-stages.json`（結義 30／45／60、情緣 40／70）：沒查到接線，季數同上式。
- 宿舍好感：`core/` 裡沒找到獨立的宿舍好感門檻。
- 第一年：唯一好感目標是「交個熟人」20（`FirstYearGoals.ts:18`、`:56`），一季剛好可達（聊天暖語＋幽默共 18、街頭初見 +10）。初見列例外與否都達得到；不需要例外。
- `Year1Goals.ts` 另有 `friend` 型目標，沒找到設定其門檻值的資料。
- 合併計算的副作用：同一人同季先送禮吃滿，聊天就不再加（反之亦然）。

---

## 接線（dc-26）與更正
底：v66-on-fe7aeec738-r4＋dc-24。補丁 `docs/patches/dc-26-season-friendship-wired.patch`（**已含 dc-23，不要另外套**）。

**要總PM 看的：結緣門檻 70。** 上限 20 之後，從 0 起最快第 4 季才能提親（原本同一季送幾件就到）。第 1 年第 3 季最多 60，所以「第 1 年秋媒人保底」很可能用不到（保底的觸發條件我沒有逐一追）。不會永久卡死。要保留原節奏的最小做法：門檻降到 60，或送作品對「可提親對象」不受限。本補丁兩者都沒做。

裁定落實：
- 友誼與情意合併算 20；夾在 `FriendshipService.add` 與 `giftFemale`。武將彼此、傭兵好感不套。
- 例外（不受限、不占額度）：第一年初見、第二年來信、頓悟首次。
- 送作品：會超過先問「這次只會加 N」；已滿擋下、不扣作品。
- 俘虜送禮照上限：已滿不扣金；剩不到 10 時第一下提示、再按才送。勸降加成吃滿從同一回合變成 5 季。
- 其他來源：有分數沒加到時跳提示，每人每季一次；武將詳情的好感數字旁顯示「本季已滿」。
- 存檔：選填 `friendshipSeason: { season, net }`；舊檔＝0；版號不升；已登記 FuMergeMigration（同人合併時相加）、sync06 白名單、`NOT_SENT_TO_V64`（雲端同步暫不帶，換裝置會歸零）。`GameSession` 的存檔組裝有加兩行。
- 翻譯鍵：`i18n-requests/season-friendship-cap.json`。

測試：全套 24327 過、4 略過；bypass／selfdraw／tsc 0。改了 8 支既有測試的前置（原本一次送 100 好感），新增接線測試 3 個。沒有實機跑遊戲，提示條與確認窗的畫面沒看過。

---

## 和春季事件帳本合併（dc-27，疊在 dc-26 上）
對象：`feat/life-next-1224`（看到的是 `953d8b278`）的 `SpringFriendshipSeasonLedger`。只剩一本帳，用 `session.seasonFriendshipLedger()`，提供同名同參數的 `gainedThisSeason`／`allowedGain`／`record`。
- **不重複記的做法**：記帳只在總入口 `FriendshipService.add`／`giftFemale` 做；`record()` 故意不做事。`allowedGain()` 只夾值，砍到時跳「本季已滿」。
- 合併時要改：`springFriendshipLedger()` 回傳 `this.seasonFriendshipLedger()`，它和 `applySpringStreetOutcome` 參數的型別改成 `SeasonFriendshipLedger`（`SeasonFriendshipCap.ts`），刪掉舊類別。
- 他們的測試要改：`Y2SpringGiftsSave` 用 `setSeasonSource`／`record(HOST_ID, 16)` 造前置，新帳本沒有前者、後者不記帳；改成 `FriendshipService.getInstance().add(HOST_ID, 16, …)`。預期值隨之變（交情會是 20 而不是 4）。
- 語意差別：舊帳只算加分合計；新帳是淨額（同季扣分會讓出空間）。
- 測試：春季事件 15 → 送禮只加 5、帳上 20（不重複）。全套 24328 過、4 略過；三項 0。沒有和他們的分支實際合併跑過。
