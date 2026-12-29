# r58 兩年八季走查（最終版）

## 1. 總結
- 四組（A/B × 種子 20261227、7）八季全部推進到 Y3S1，stuck=null，errors=0。
- 五項必做都有跑：登入、街訪、年末、抽卡、兌換。
- 付費抽（200 抽，各 1 券）走正式 RewardGachaPort.pull，扣款與入帳都有。
- 發現一個真 bug：帳本只留最近 200 筆發放紀錄，超過就丟最舊的。Y1S1 做了 200 抽後，街訪首訪獎 50 銀被重送，重送時重新入帳（replayed=false）。
- 腳本問題已修（見第 5 節），不是產品問題。

## 2. 做法
- 工作樹：/home/user/acc/wt-walk（detached 447e590ad，npm ci 已完成，保留）。
- 驅動：r58/two-year-walk.ts（由 r57 版改）。執行時複製到 wt 的 tests/，跑完已刪。
- 指令（在 wt 根目錄）：
  WALK_MODE=A|B TEN_SEED=20261227|7 TEN_YEARS=2 TEN_FY=1 TEN_OUT=<json> TS_NODE_PROJECT=tsconfig.test.json node -r ts-node/register/transpile-only -r ./tests/register-cc-test-stub.js -r ./tests/register-tsconfig-test-paths.js tests/two-year-walk.ts
- 每季主流程（fiveItems）：
  ① 登入：LobbyScene._claimDailySubsidy（重置旗標＝重開大廳）。
  ② 街訪：resetStreetFirstVisitMemory 後 claimStreetFirstVisitReward。
  ③ 年末：retryYearEndReward（歲末補送）。
  ④ 抽卡：Y1S1 正式 _rollDestinyRound（POOL_DESTINY，免費開局抽）；之後同鍵重送。
  ⑤ 兌換：Y1S1 正式 exchangeSupportCard；之後再兌一次。
  ⑥ 付費抽：Y1S1 RewardGachaPort.pull（mentor-pool，券 1/抽，共 200 抽）；重送用同 requestId。
- 存讀檔後重觸發：save → load → 再跑 fiveItems 與舊 replay，比對 grant 增量與貨幣。
- 錢包：bindWalletAuthority(GachaWalletPort) 照 ServiceLoader 綁定。

## 3. 每組每季一表
抽卡與兌換只在 Y1S1 真做。登入、街訪、年末每季都做。「重觸發」指存讀檔後再跑一次。

| 組 | 季 | 登入（食糧） | 街訪 | 年末補送 | 付費抽（券） | 重觸發新增 grant |
|---|---|---|---|---|---|---|
| A 20261227 | Y1S1 | +400 | 發 50 銀 | ok，無新增 | 200 抽，券 210→10 | 3（見第 4 節，修補前） |
| A 20261227 | Y1S2–Y2S4 | 0 | replayed | ok | — | 0 |
| A 7 | 同上 | 同上 | 同上 | 同上 | 同上 | 3（Y1S1）、其餘 0 |
| B 20261227 | 同上 | +400 | 同上 | 同上 | 同上 | 同上 |
| B 7 | 同上 | 同上 | 同上 | 同上 | 同上 | 同上 |

兌換（Y1S1）：A/B 兩種子皆 ok:true。兌換只扣 pity 的兌換計數，不扣券或幣（exchange#delta 為空）。

## 4. 發現
1. 領獎紀錄只留 200 筆，一次性鍵被擠掉後會再發（已知問題，已有修補）。
   - 走查裡的情形：Y1S1 抽 200 次後，街訪首訪獎 50 銀在存讀檔後又入帳一次。
   - 位置：shared/reward/RewardRules.ts 的 trimGrants。
   - 修補：docs/patches/r58-reward-grant-keep.patch。套上後用同一組（A、種子 20261227、跑 1 年）再跑：街訪回 replayed=true、0 銀。只驗了這一組。
2. 重觸發出現的另外兩個新鍵，判斷不是玩家會遇到的重發（讀結果推論）：
   - support-ticket:first-battle：主線沒領過，重觸發才第一次領。
   - opening:destiny:*：腳本在舊紀錄被擠掉後，硬用同一把舊鍵重送開局抽。
3. 付費抽：200 抽後券 210→10，扣款數相符。重開後同一請求是否不再扣，沒有逐筆核對。

## 5. 腳本問題（已修）
- 兌換 POOL_NOT_FOUND：支援卡表沒載入、教官池展開沒帶 supportCardItemMembers。已照 ServiceLoader L968 與 LobbyScene L13215 補上。
- 付費抽 E303：沒綁錢包權威。已照 ServiceLoader L442–448 綁 GachaWalletPort。
- 付費抽 NO_TICKET：來源 kind 要用 shop（RewardCommands L228）。已改為 RewardGachaPort.pull。
- 舊腳本 :610 pool 鍵用 reward.claim 傳 bundleId：已改為 reward.roll＋poolId。

## 6. 限制
- 無畫面：看不出被別的視窗蓋住。
- 登入：notice 的 Cocos 節點是替身，拋 parent.addChild；扣款與發放在它之前完成。
- 券來源：200 張券用替身 grantCurrency 補足（開局禮包來源未驗）。
- 抽卡 POOL_DESTINY 是開局免費抽，扣款不適用。
- 兌換：只驗到 ok:true 與獎勵，扣點的數字沒有單獨比對。
- 未做分支副本；重觸發在同一 session。
- 沒走：年終典禮頁、結業、開獎、抓周、及冠、提親、街訪找人過程（只打 claim）、戰鬥 recordBattle 逐筆核。

## 7. 沒驅動到／沒比對
- 年終典禮頁 claimYearEndCeremonyReward：未走。
- 街訪找人過程：只打 claim，找人流程未走。
- 結業、開獎、抓周、及冠、提親：未走。
- 戰鬥 recordBattle 重送：沿用舊腳本，有跑但未逐筆核對。
- 兌換扣點的數字：未單獨比對。
