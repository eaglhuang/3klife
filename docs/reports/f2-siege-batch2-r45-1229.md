# F2：丟城相關第二批（底 cloud/v66-r45 `88c3175289`）

## 套用順序（都在 docs/patches/，依序 `git apply` 即可）
1. siege-city-fall-r45.patch（不應戰丟城，前已交）
2. betray-pending-ally-r44.patch（背盟作廢，前已交）
3. siege-oldsave-r45.patch：舊存檔進行中的圍城，現行已給倒數與應戰機會，只補測試
4. siege-lost-replay-r45.patch：丟城通知補彈
5. siege-lost-ally-r45.patch：丟任一城，待命盟軍作廢（總PM 裁；全局一位、不分城）
6. population-first-defense-r45.patch：第一次守城大敗人口也免
7. vacate-dead-retired-r45.patch：陣亡／退役等清職務（新開關 vacateDeadPosts 預設開）

## 驗證
- 型別 0 錯。七件疊起來全套：25648 過、5 略過、1 紅（I18nPermission 基線）。
- 依序套用後的樹與跑全套的樹相同（3～7 推上去的檔已逐字比對）。
- DefenseBattle 大敗人口測試：前置改為「已守過第一次」，斷言沒改。

## 行為與限制
- 丟城補彈：由存檔戰事紀錄推，只補最近一季；「看過」記本機。分局只靠家族代號，同家族重開且季號不變小可能誤判。沒做大廳實機驗證。
- 盟軍作廢：季報一句說明，i18n 申請檔 `i18n-requests/1229-b-siege-lost-ally.json`。
- 清職務：陣亡、退役／轉教官、離隊（依 RET-10）；被擒照舊。被擒也要清：`V66Switches.ts` 的 `vacatePosts: false` 改 `true`。
- 丟城開關前後：守城勝率 20 格（各 200 局）完全相同；該次十年 10 局沒走到丟城。會攻城的玩家（sili 5 局，攻城直接記勝）：圍城 8～10 次，重排前丟城 4～5 次。
- 攻城量測腳本：f2-siege-play-r45.patch。

## 未做
- 盟軍讀檔後消失：需新存檔欄位，等裁。最小設計：選填欄 `pendingAlly?: { nationId, generalId, generalName, troop, nationTroops }`（與現有 `_pendingAlly` 相同）；沒有欄位＝沒有待命；讀檔時勢力已滅或非盟友就丟棄。現有 `allyAid` 正規化會丟多餘欄位、歷史上限 12，不能借放。
- 真 BattleController 守城 20 場。
- 任務卡上鎖：派工沒有 task-id，沒上鎖。
