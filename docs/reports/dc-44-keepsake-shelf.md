# dc-44 信物收藏第一版 7 件（底 v66-r13＋dc-43，預覽版限定、預設關）

## 開法
`?keepsake=1`（僅 Creator 預覽版）。大廳左緣多一顆「收藏 n/7」鈕（在「天下大勢」鈕下方），按了打開清單；純文字＋現成彈窗底板，沒有圖。

## 7 件（照 keepsake-gaps.md ④）與觸發
| 藏品 | 觸發事件 | 本版判斷依據 | 單次？／注意 |
|---|---|---|---|
| 金蘭譜 | `GameSession.formSwornPact`（GameSession.ts:2044；呼叫端 LobbyScene.ts:5164、LifeProtoScene.ts:3259） | `swornState().pacts` 有任一筆 | 收藏只算第一次；割袍後紀錄仍在 |
| 首捷戰旗 | 戰後寫名冊（BattleRoster.ts:419） | 名冊任一人 `battleRecord.wins>0` | 第一次勝仗；打過勝仗的人全離世會變回未得 |
| 結業冠帶 | 結業（GameSession.ts:2314） | `lastAcademyGraduate` 有值 | 每個孩子都會結業，收藏只算第一次 |
| 甲等榜文 | 同上 | 最近一屆評級 S 或 A | 只看得到最近一屆；下一屆評級低會變回未得 |
| 里正木牌 | 出巡民心入帳（LobbyScene.ts:3108 → `commitOutingMorale`） | `cityEconomy.outingSeason` 有值（新增只讀 getter `hasOutingRecord`） | 第一次出巡 |
| 粗布圍裙 | 打工結算（`commitLifeWork`，GameSession.ts:3034；LifeProtoScene.ts:5802） | 打工次數表非空 | 第一次打工 |
| 第一枚市錢 | 雜貨鋪買賣（LifeProtoScene.ts:5510 開店）／寄售板買進（LifeListingBoardPanel.ts:222） | 雜貨鋪紀錄非空，或寄售有我方成交 | 第一次買賣 |

行號為 r12 盤點時的位置，r13 可能差幾行。
- 半數／集滿先不顯示（照 keepsake-gaps.md 第 64 行），沒有獎勵與加成。
- 不含成親類藏品，沒有未成年相關畫面。
- 「甲以上」先訂為 S／A，暫定。

## 還不會保存
只照現有紀錄現算，上表標出的情況會變回未得。要做到「不收回、重新開始保留」需存放處，見 `keepsake-storage-design.md`（送裁）。

## 驗證
r13＋dc-43＋本補丁全套 24648 過、4 略過、0 紅；tsc 0；缺鍵／自畫／資源繞過／展開守門與語法過；全檔型別錯誤數與 r12 原本相同（356），沒有新增。大廳接線沒有自動測試，沒看引擎畫面。第一輪紅 1（後備字沒有中文）已修。

## 四題自查
1. 有得選：**不足**。本版只能看，沒有選擇。下一版加「擺一件到大廳」。
2. 有回應：**弱**。入口鈕件數會變、清單標已得；之後沒有人提起。下一版加每件點開看當時的事。
3. 接得上：**沒有**。收藏不影響下一件事（半數／集滿獎勵照缺料表先不做）。
4. 可以調：7 件清單與條件在 `KeepsakeShelf.ts` 的 `SHELF`，不在資料檔；沒有數值。下一版移到資料檔。
