# r58 兩年八季走查（分支版）

## 1. 做法
- 工作樹：/home/user/acc/wt-walk（detached 447e590adc，已套 r58-reward-grant-keep.patch，npm ci 完成，保留）。
- 驅動：r58/two-year-walk.ts，跑時複製到 wt 的 tests/，跑完已刪（wt 內只剩工作樹本體）。
- 每季末：session.save → createSnapshot 存 X。
  - 分支 B：applySnapshot(X) → 重觸發「上一季新增的 grant 鍵」對應的領獎入口（含登入、街訪、年末、抽卡同鍵、兌換同鍵、付費抽同 requestId、重送既有鍵）→ 推下一季。
  - 分支 A：applySnapshot(X) → 直接推下一季（主線）。
  - 兩支推之前都重設亂數種子（同一季同種子）與假時鐘，並還原腳本端狀態（battleSeed、born、five）。
- 比對：grant（鍵＋種類＋結果）、食糧、兵、金銀、券、道具、士氣、名聲。兩支差應為 0。
- 指令（wt 根目錄）：WALK_MODE=A|B TEN_SEED=20261227|7 TEN_YEARS=2 TEN_FY=1 TEN_OUT=<json> node -r ts-node/register/transpile-only -r ./tests/register-cc-test-stub.js -r ./tests/register-tsconfig-test-paths.js tests/two-year-walk.ts

## 2. 每組每季表（分支 A＝主線）
共 8 季（Y1S1–Y2S4），四組皆 stuck=null、errors=0、推進到 Y3S1。
Y1S1 為主線、其餘 7 季各有一組分支比對（forks=7）。

| 季 | A 20261227 主線 | A 7 主線 | B 20261227 | B 7 |
|---|---|---|---|---|
| Y1S1 | 大街相遇；出征敗；街訪首訪；付費抽 200；抽卡；兌換 | 同 A 20261227 | 大街相遇；抽卡；兌換；付費抽 | 同 B 20261227 |
| Y1S2 | 出征勝；季首勝 | 同左 | 無出征；季首勝無 | 同左 |
| Y1S3 | 出征勝；阿米十封 | 同左 | 出征勝；阿米十封 | 同左 |
| Y1S4 | 出征勝；年終賞 | 同左 | 出征勝；年終賞 | 同左 |
| Y2S1 | 入學 zhao-yun；結業 C | 同左 | 無學府（B 模式不送學府） | 同左 |
| Y2S2 | 結緣毛玠＋趙娥 | 結緣毛玠＋趙娥 | — | — |
| Y2S3 | 結緣毛玠＋董宜 | 結緣毛玠＋董宜 | — | — |
| Y2S4 | 出征勝；年終守城敗 | 同左 | 年終守城勝 | 同左 |

分支比對（每季一列，diff＝A 與 B 不同的項數）：

| 季末 | A 20261227 | A 7 | B 20261227 | B 7 |
|---|---|---|---|---|
| Y1S2 | 還原 否；重觸發差 4；diff 3 | 同 | 還原 否；重觸發差 4；diff 3 | 同 |
| Y1S3 | 還原 是；diff 0 | 同 | 還原 是；diff 0 | 同 |
| Y1S4 | 還原 是；diff 0 | 同 | 還原 是；diff 0 | 同 |
| Y2S1 | 還原 否；diff 0 | 同 | 還原 否；diff 0 | 同 |
| Y2S2–Y2S4 | 還原 是；diff 0 | 同 | 還原 是；diff 0 | 同 |

## 3. 比對結果（該發 vs 實發）
- 登入：DailyJadeSources.ts:42 daily-jade:login:<日>；食糧 +400 只在首次登入。重觸發不增量。
- 街訪：StreetEntry 首訪鍵 streetFirstVisit:v1，只發一次；重觸發回 replayed。
- 大街相遇：FirstYearMeetPage 沒有發放呼叫，該發 0、實發 0。
- 學府結業：SupportTicketSources.ts:38 support-ticket:graduation:<子嗣>；Y2S1 實發 1 筆。重觸發不重發。
- 結緣：BreedingService 沒有發放呼叫，未找到該發規則；實發 0。
- 抽卡一次：LobbyScene.ts:13272 opening:destiny:<時戳>；實發 1 筆。重觸發同鍵不重發。
- 兌換一次：SupportExchange 兌換成功；扣點數字（reward.pity 前後）已寫入結果 exchangePityDelta，本次未逐筆核對。
- 付費抽 200 抽：券 210→10，扣款相符。

## 4. 分支差異（重點）
1. Y1S2 季末分支：B 比 A 多一筆 support-ticket:first-battle（主線沒領到，重觸發才領）。遊戲另有兩道領取：戰後結算（GameSession.ts:14013）與讀檔進大廳補領（GameSession.ts:5325）；本腳本的分支 A 沒走大廳補領。主線戰後為何沒領到，沒查清。
2. Y1S2 分支：opening:destiny 的 grant 鍵時戳兩支不同（LobbyScene.ts:13272 用 Date.now()）。非確定性來源：時戳鍵重送時找不到同一把。
3. 還原不完全相同：Y1S2、Y2S1 兩次 applySnapshot 後快照與原快照不一致（fidelity 否）。來源未查明；兩支都從同一快照還原，所以不影響兩支之間的比較，但不能證明讀檔無損。

## 5. 學府 zhao-yun Y2S1 同季入學就結業：查證
- 結論：遊戲設計，不是腳本造成。依據規格書「培育36回合學府育成與外界一季時間凍結銜接」：36 回合＝外界 1 季。
  - AcademyTypes.ts:47 ACADEMY_TOTAL_TURNS = 36。
  - GameSession.ts:8516、11550：學府修業中外界時間凍結；結業後才推進 1 季（腳本記在 rec.events「結業推進 1 季」）。
- 腳本捷徑已修：
  - 原本結業直接呼叫 session.graduateFromAcademy，跳過結業卡。現在先走 AcademyGraduationController.show（宿主 graduate＝同一方法）；卡開不成才直接呼叫。
  - 原本結業前有 settlePendingGraduation 補結業，已移除（它是舊存檔的恢復路徑，不是玩家流程）。
- 結果：Y2S1 入學與結業皆在同一季，屬預期。卡是否真的開成功，看結果 academy.viaCard（本次未逐筆記錄，見限制）。

## 6. 限制
- 分支不是「另建 new GameSession」：services() 與場景都綁同一個單例，只能用 applySnapshot 讀回。
- 場景暫態旗標（例如 _subsidySettled、_yearEndPrep）不還原。
- 還原不完全相同（見第 4 節 3）。
- 結業卡 AcademyGraduationController 的 view 只給翻譯函式，沒驗畫面；卡開不成的情況只記錄在 events。
- 兌換扣點數字未逐筆核對；大街相遇、結緣的「該發」規則是讀程式碼判定，不是查表。
- 登入「該發」只看首次食糧，未逐日核對。
- 沒驅動到：年終典禮頁 claimYearEndCeremonyReward、街訪找人過程、俘虜處置、頓悟小卡、戰法表現、盟軍、開獎之外的抓周細節。
- 無畫面：看不出被別的視窗蓋住。

## 7. 沒驅動到／沒比對清單
- 年終典禮頁（claimYearEndCeremonyReward）：未走。
- 街訪找人過程：只打 claim。
- 結業卡畫面與演出：只驗 graduate 結果，未驗畫面。
- 兌換扣點數字：未逐筆比對。
- 結緣發放規則：未找到，未比對。
- 戰鬥 recordBattle 重送：沿用舊腳本，逐筆未核對。
