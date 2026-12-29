# 十年（40 季）估算：三類永久鍵（重做版）

量測：正式服務路徑（createLocalApi + 同 SupportExchange 測試的 rig，加記憶體錢包），量整筆 stored grant 的 JSON.stringify 位元組。


## 單筆實量
| 鍵 | 來源（正式路徑） | 鍵長 | 整筆 bytes |
|---|---|---|---|
| support-exchange:N | exchangeSupportCard → reward.claim（bundle BUNDLE_SUPPORT_EXCHANGE_SIMA_HUI） | 18 | 542 |
| redeem:support-exchange:N | exchangeSupportCard → reward.pity.redeem（refId redeem:POOL_SUPPORT） | 25 | 323 |
| outing-box:{seed} | claimOutingBox → reward.claim（BUNDLE_OUTING_BOX_GOLD_200） | 17 | 499 |
| redeem:{legacy}:{req}（保底兌換，其他池） | reward.pity.redeem（同形狀，鍵長依 legacy id 與 requestId） | 25 | 323（同形狀量測） |

一次抽卡交換＝兩筆（542＋323＝865 bytes）。

## 功能對應（查證）
- support-exchange:N：教官兌換，每 200 抽 1 次資格。assets/scripts/core/gacha/SupportExchange.ts:173（bundle grantKey）；池設定 assets/resources/data/gacha-reward-pools.json（gacha-reward-pools.json:187，POOL_SUPPORT tallies，creditEvery 200）。
- redeem:…：保底兌換（pity 扣資格），不是兌換碼。assets/scripts/core/gacha/RewardGachaPull.ts:324；assets/scripts/core/gacha/SupportExchange.ts:175。
- 兌換碼：assets/scripts 內搜不到「兌換碼／redeemCode」，此功能不存在，故不計。
- outing-box:{seed}：出巡滿分盲盒，每趟出巡一鍵。assets/scripts/core/outing/MysteryBox.ts:110-112；入帳 assets/scripts/core/managers/GameSession.ts（claimOutingBox）。

## 上限（扣除後的次數）
- 抽卡交換：每 200 抽才 1 次資格（creditEvery 200）⇒ 次數 ≤ 抽數／200。
- 保底兌換（redeem:）：同樣每 200 抽 1 次資格 ⇒ 與抽卡交換同速率（支援池）。
- 出巡盲盒：mystery-box.json:4 dailyLimit=3，但 MysteryBox.ts:73-77 超過只換成 overflowKind（pouch），仍會入帳一鍵 ⇒ 只限「當日高階盒」，不限筆數。全 code 沒找到每季出巡次數上限；季長也未找到。因此重度假設 3 趟/天×90 天/季，屬假設，無程式上限佐證。

## 假設
- 一般玩家：支援池抽 100 抽/季（⇒ 0.5 次交換/季，20 次/40 季）；出巡盲盒 4 個/季。
- 重度玩家：支援池抽 200 抽/季（⇒ 1 次交換/季，40 次/40 季，已是該池速率上限）；出巡盲盒 3/天×90 天＝270/季（無上限佐證，偏悲觀）。

## 結果（40 季累計，永久類不裁，全保留）
| 類 | 一般：次數 | 一般：bytes | 重度：次數 | 重度：bytes |
|---|---|---|---|---|
| support-exchange: | 20 | 10,840 | 40 | 21,680 |
| redeem:（支援池交換的保底扣資格） | 20 | 6,460 | 40 | 12,920 |
| outing-box: | 160 | 79,840 | 10,800 | 5,389,200 |
| 合計 | 200 | 97,140（約 97 KB） | 10,880 | 5,423,800（約 5.4 MB） |

## 說明
- 數字是整筆 stored grant 的 JSON 位元組，未計存檔外層壓縮，也未計重度 result 內容變大的情況（實量 result 為單一效果套件）。
- 重度 outing-box 數字是 3/天×90 天的假設上界，若實際出巡次數較少會大幅下降。
- 可裁類（登入鍵等）不在表內，依 200 上限封頂。
