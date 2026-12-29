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
- outing-box:{seed}：出巡滿分盲盒，每個任務一鍵。assets/scripts/core/outing/MysteryBox.ts:110-112；入帳 assets/scripts/core/managers/GameSession.ts（claimOutingBox）。

## 次數上限
- 抽卡交換、保底兌換：支援池每 200 抽各 1 次（gacha-reward-pools.json:187 creditEvery 200）。
- 出巡盲盒：**每季最多 6 筆**。出巡趟數本身沒有上限（不耗精力：core/outing/OutingCandidates.ts:4-8），但盲盒鍵＝任務 id＋存檔種子，同一任務只領一次；任務板每季 4～6 個（core/outing/OutingBoard.ts:13-14、57，id 為「季種子-序號」）。要滿分才有盒（core/outing/OutingSession.ts:216）。
- 更正：舊版寫重度 10,800 筆（每天 3 趟×90 天），是錯的。mystery-box.json:4 的 dailyLimit=3 目前沒有任何地方呼叫，也與筆數無關。

## 假設
- 一般玩家：支援池 100 抽/季（交換 20 次/40 季）；盲盒 4 個/季。
- 重度玩家：支援池 200 抽/季（交換 40 次/40 季）；盲盒 6 個/季（硬上限）。

## 結果（40 季累計，永久類全保留）
| 類 | 一般：次數 | 一般：bytes | 重度：次數 | 重度：bytes |
|---|---|---|---|---|
| support-exchange: | 20 | 10,840 | 40 | 21,680 |
| redeem:（保底扣資格） | 20 | 6,460 | 40 | 12,920 |
| outing-box: | 160 | 79,840 | 240 | 119,760 |
| 合計 | 200 | 97,140（約 97 KB） | 320 | 154,360（約 154 KB） |

## 說明
- 每筆約 0.3～0.55 KB；單看寶箱要約 1 萬次滿分出巡才到 5 MB（伺服器請求上限），40 季最多 240 次。
- 數字是整筆 grant 的 JSON 位元組，不含整份存檔的其他資料。
- 可裁類（登入鍵等）不在表內，依 200 上限封頂。
