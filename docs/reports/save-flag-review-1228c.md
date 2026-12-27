# 覆核：第一年存檔標記 firstYearRework（F，9326d8ac0）

底 cloud/stack-1228-b e490c2534f；主補丁（略過 ServiceLoader）＋ loader-after-claimfix 兩支都套得上。只查不改。

## 結論：不可收（改掉第①項即可收）

| 項 | 結果 |
|---|---|
| ① 舊存檔不被判成新流程 | **不過** |
| ② 存、讀、重開標記都在 | 過 |
| ③ 伺服器不認得時整批不被丟 | 過 |
| ④ 衝突、換帳號、匯入不貼錯 | 過 |
| ⑤ 總開關開→關 | 標記行為過；關掉後有卡關風險（補丁前就有） |

## ① 舊存檔可能被永久判成新流程
重現（P1）：總開關關著開舊流程新局（名冊裡有待入學的趙雲少年），再讓同在六人名單的一位也帶 needs-academy；開總開關讀入。
- isReworkSave() 回 true，存檔寫入 firstYearRework: true。
- 之後兩人都念完學府（旗標清掉）再讀：**仍是 true**。

原因：isSixYouthRoster 只要六人中兩人待入學就算。原本這只是暫時誤判，念完就回舊流程；補丁把它記進存檔，回不來。createSnapshot 會呼叫 isReworkSave()，所以存一次檔就定案。
第二位怎麼來（讀碼，沒用培育流程實跑）：NurtureService.markNeedsAcademy 會給沒有 graduationRating、不是少年版的成年武將補 needs-academy，抽到的趙雲以外五人培育後即符合。

建議（GameSession.isReworkSave，約三行）：判斷照舊，但只有六位都在名冊且都待入學才記成標記：
```ts
if (!isSixYouthRoster(roster)) return false;
this._firstYearRework = firstYearFlowConfig().youthIds.every((id) => roster.some((g) => g.id === id && g.hiddenFlags?.includes('needs-academy')));
return true;
```
本機試過：P1 變成不寫標記、念完回舊流程；FirstYearSaveFlag、FirstYearSixYouths 仍全過。（沒跑全套。）

## ② 存、讀、重開
P2：新局自動存 → 新 session 讀回為 true → 清掉待入學旗標、存、再開一個 session 讀，仍是新流程且欄位在；開新局清掉。匯出／匯入保留 true。

## ③ 伺服器不認得
P3：真的 SyncManager＋用現行白名單驗證的假伺服器。
- 有暫緩清單：delta 200、409 重送後 merged、full 200，送出的內容都不含標記。
- 對照（清單清空）：delta 400、409 重送被退→server-wins（本機變更被蓋）、full 整包 400。暫緩清單是必要的。
- 部署順序：伺服器白名單上線後才可清 FirstYearSaveHeldBack。

## ④ 不貼錯
P4：衝突 server-wins／merged 且 npcPlayerId 相同才補回；別局、伺服器版沒有 id、本機沒標記、沒有 lastLocal 都不貼。匯入沒有標記的檔蓋過有標記的 session，不沿用舊標記。
- 專案沒有換帳號功能（SyncManager 的 PLAYER_ID 是寫死的測試值，補丁前就有）；換帳號等同「別局」這條。
- 限制（F 已寫）：換裝置拉回的存檔沒有標記，少年畢業後會回舊流程。

## ⑤ 總開關開→關→開
P5（用新流程開局存檔）：
- 關：走舊流程，標記保留；再開：回新流程。
- 關著時六位全不可出戰、resolveLeadGeneralId 回空、學府未開課。也就是**出不了征**，要等有人念完學府或另得成年武將。舊流程下學府入口能不能走到、要多久，沒在引擎驗。
- 補丁前同樣如此（未畢業前本來就看名冊判斷、關開關即走舊流程），非本支引入。建議：總開關一旦對玩家打開就不要關；要關得另想這批存檔的去路。
- 正式設定目前 firstYearRework 為 false。

## 驗過與沒驗
- tsc 0；全套 23702 過、5 紅（缺圖／圖清單類，本支沒動圖）。
- 探針是暫用測試，驗完已刪，沒進任何補丁。
- 沒驗：引擎、瀏覽器、真機、真同步伺服器；培育流程實跑產生第二位待入學；關開關後的實際大廳操作。
