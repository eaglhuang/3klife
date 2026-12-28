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
