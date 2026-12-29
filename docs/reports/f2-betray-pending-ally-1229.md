# F2：背盟／解盟時待命盟軍作廢（總PM 12/29，底 cloud/v66-r44 `e900e370`）

## 補丁
`docs/patches/betray-pending-ally-r44.patch`（sha256 f544d7ff8b0223b174d95bba26508d59d160479174533ed9e5b3a8a8bf1a3f7a）
和 first-defense-protect-r44.patch 都改 `GameSession.ts`，區段不重疊。

## 退費：0，因為邀請沒花任何東西
- `inviteAllyAid`（GameSession.ts:3525）不扣金、糧、拜帖、次數、邦交。
- 冷卻、次數、盟軍兵要到出征 `takePendingAlly`→`commitAllyAid` 才記；作廢會在這之前，所以都沒寫。
- 待命狀態不進存檔，讀檔就沒了，不會重複退。
- 你原本說「記不到花費就按固定價退」。這裡是沒花費，退固定價等於白送，所以沒做。**若產品上邀請該收費，請裁價格，另開一件。**

## 做法
判定＝勢力不存在、滅亡或非盟友。在 `setRivals`（宣戰、背盟都走這裡）與季結算後當下作廢；同季再結盟不會復活。

## 測試
- 新增 `tests/BetrayPendingAlly.test.ts`：宣戰、背盟、解盟、AI 背盟、同季再結盟、仍是盟友、重邀不扣冷卻。修前 6 紅，修後綠。
- 型別 0 錯。三支守門與 AllyAid*、FallenPendingAlly：93/93。
- 全套（本補丁＋first-defense＋popup 測試修正）：25617 過、1 紅（I18nPermission 基線）、5 略過。
- 沒驗：AI 背盟只用狀態模擬，沒跑真季結算；畫面實機沒看。
- 查不到 `dissolveAlliance` 的實作（只有介面與按鈕）；它若之後接上且經 `setRivals`，會一併生效。

## 補跑：hard、第一次守城（第 2 年）100 局，種子 20261227 起
| 打法 | 保護 | 勝／敗 | 主將倒下 | 事後 被擒／陣亡／離隊 |
|---|---|---|---|---|
| 代打 | 開（套補丁） | 80／20 | 19 | 0／0／0 |
| 代打 | 關（對照） | 80／20 | 19 | 15／2／0 |
| 普通 | 開（套補丁） | 39／61 | 49 | 0／0／0 |
| 普通 | 關（對照） | 39／61 | 49 | 38／5／4 |

勝率沒變。引擎錯誤 0。

子代理：本輪 lite-reader 1、lite-writer 2、其他 0；累計 lite-reader 3、lite-writer 17（另續派 9 次）、其他 0
