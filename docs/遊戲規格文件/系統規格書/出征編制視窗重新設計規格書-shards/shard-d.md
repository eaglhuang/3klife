# 出征編制視窗重新設計規格書（分片索引） — 實作卡、i18n、驗收、邊界、開放項（§13-§17）

> 這是 `出征編制視窗重新設計規格書.md` 的「實作卡、i18n、驗收、邊界、開放項（§13-§17）」分片。完整索引見 `docs/遊戲規格文件/系統規格書/出征編制視窗重新設計規格書.md`。

## 13. 實作卡拆分（只寫在本文件；開卡由總 PM 排程）

### 13.1 與開放 PR 的檔案重疊（2026-12-10 盤點）

| 開放 PR | 內容 | 與本規格相關檔案 |
|---|---|---|
| #3456 | 部署拖曳殘影、資訊窗不蓋剋制提示 | `battle/shared/DeployLaneHint.ts`、`battle/views/BattleScene.ts`、`ui/components/DeployComposite.ts` |
| #3451 | 部署時顯示兵種剋制與路線提示 | `battle/shared/DeployLaneHint.ts`、`BattleScene.ts`、`DeployLaneHintView.ts`、i18n（zh-TW／en）；**剋制資料來源，卡 C 要重用而非另造** |
| #3542 | 812x375 剩餘觸控區補到 48px | 觸控尺寸準則；與編制視窗無檔案重疊，**版面驗收要對齊同一 48px 標準** |
| #3710 | 虎符欄卡槽資料驅動、不限 4 格 | `core/systems/TallyCardSlots.ts`、`core/managers/GameSession.ts`、`BattleScene.ts`／`BattleSceneFlow.ts`／`BattleSceneLoader.ts`、i18n（zh-TW／en）；**「不再限 4 格」可能改變本視窗「右四格卡槽」的槽數來源，卡 B、C 須改讀同一個卡槽數 API，不得寫死 4** |

通則：i18n 四語檔（`zh-TW/en/ja/zh-CN.json`）是所有 PR 共同熱點，**每張卡只在檔案尾端新增自己前綴的鍵**，合併衝突時取雙方聯集；`GameSession.ts` 與 #3710 重疊的卡要等 #3710 合併後再開工，或改動限定在新增 getter。

### 13.2 實作卡清單

| 卡 | 內容 | 依賴 | 主要檔案 | 與開放 PR 重疊 |
|---|---|---|---|---|
| **A 候選修正與原因顯示（純邏輯）** | ①用轉蛋存檔驗證原因 4 並回寫；②新增 `getRosterView()`（全名冊＋`DeployCheck`＋`isNew`＋`enrolledSeason`）；③`LoadingScene` 預覽轉蛋改走 `enrollGenerals`；④虎符候選改為玩家持有；⑤`recommend*` 對新將納入、同血統換次佳；單元測試（含固定存檔快照） | 無（最先做） | `GameSession.ts`、`BattleRoster.ts`、`PreBattleRecommend.ts`、`LoadingScene.ts`、`tests/` | `GameSession.ts` 與 #3710 重疊，等其合併或只加 getter |
| **B 入口放寬與「本次已確認」旗標** | `_chooseSortieMode` 放寬為有 encounter 即開；`_loadoutConfirmedThisSortie` 旗標與重置時機；教學戰規則（§7.3）；世界地圖入口統一；避免無限循環的單元／無頭測試 | 無（可與 A 並行） | `LobbyScene.ts`、`BattleEntryParams`（`firstBattleOpensLoadout`） | 無 |
| **C 一鍵最佳陣容演算法** | `counterScore`（重用 #3451 的剋制資料）、兩階段選擇、鎖定主將、卡槽用持有虎符、可復原、理由文案；數值入 `prebattle-recommend-weights.json`（新增 `counter*` 欄位，版本 2） | A | `PreBattleRecommend.ts`、`prebattle-recommend-weights.json`、`SortieSetupController.ts`、`tests/` | **#3451**（剋制資料來源，須先確認其資料結構已合併）、#3710（卡槽數） |
| **D 頭像列與新版面** | `sortie-setup-main.json` 重排（左主將＋右四格＋底列）；底列虛擬列表／節點池；頭像格元件（NEW／不可出戰原因／剋制徽）；點選／對調／拖放；參謀／後勤改頭像選擇（取代 `cycle` 畫面呼叫）；812x375 與 1920x1080 截圖驗收；卡槽帶隊武將（資料欄不存在時只顯示） | A（`getRosterView`）、B | `sortie-setup-main.json`、`LobbyScene.ts`、`SortieSetupController.ts`、`GeneralAvatarLoader` 呼叫端、新元件 | #3542（觸控 48px 標準對齊）、#3710（四格→資料驅動） |
| **E 儲存預設 V2** | `SortieLoadoutPreset` 擴充版本 2（deck、slotLeaders）、讀舊檔補預設、套用時失效置空顯示原因；測試 | A、D | `SortieLoadoutPreset.ts`、`SortieSetupController.ts`、`tests/SortieLoadoutPreset.test.ts` | 無 |
| **F 邀請彈層與盟軍接線** | 邀請彈層（盟軍頁籤）、對接 doc_spec_1596 的 `listAidCandidates`／`rollAidResponse`／`commitAidStart`；援軍到場回合 `allyArriveTurn = 2`；`ally-aid-tuning.json`；通知 doc_spec_1596 卡 E 負責者：邀請入口改在編制視窗，戰鬥底部列只顯示狀態 | D；doc_spec_1596 卡 A、B（`AllyAidDecision.ts` 與 `allyAid` 存檔，**若未合併先用介面 stub**） | 新彈層元件、`LobbyScene.ts`、`ally-aid-tuning.json` | #3710（BattleScene／Flow 援軍進場物件）、#3456/#3451（BattleScene.ts 同檔不同區） |
| **G 好友援軍資料與借用** | `FriendEntry`／`FriendGeneralSnapshot`／`friendAid` 存檔；本機 adapter 與 API 介面（共用 base）；借用冷卻與每日上限；好友頁籤；援軍單位工廠與盟軍共用；戰後給好友的日報行 | F（共用彈層與援軍單位工廠）、共用 base 框架 | 新 `FriendAid*.ts`、`SharedBasePorts.ts`、存檔層 | #3710（`GameSession.ts`） |
| **H i18n 四語** | §14 鍵清單 × zh-TW／zh-CN／en／ja；寬度風險盤點（812x375）；`i18n-four-locale-check` 通過 | 各卡文案定稿後（可分批隨 A～G） | `assets/resources/i18n/*.json` | **全部開放 PR**（尾端追加、取聯集） |
| **I 玩家視角驗收** | 照 §15 清單實點截圖；812x375 與 1920x1080；含新抽到轉蛋將、非首戰、教學戰、邀請流程 | A～H | `artifacts/playtest-checklist`（驗收截圖） | 無 |

建議順序：A ∥ B → C → D → E → F → G → I；H 分批隨各卡。D 做完即可先發版（玩家立刻看到頭像列與每戰可開窗），F／G 可後發。

## 14. i18n 鍵清單（四語：zh-TW／zh-CN／en／ja，前綴 `sortie.` 與 `prebattle.`；全部白話，不出現「AI／系統」字樣）

| 鍵 | zh-TW 預設文案（暫定） | 備註 |
|---|---|---|
| `sortie.title` | 出征編制 | 沿用 |
| `sortie.confirm.go` | 出征 | 戰前入口確認鈕 |
| `sortie.confirm.done` | 完成 | 大廳入口確認鈕（沿用） |
| `sortie.cancel` | 取消 | |
| `sortie.lead.locked` | 這一關是指定這位帶隊 | 鎖頭提示 |
| `sortie.lead.substitute` | 代班 | 角標 |
| `sortie.slot.empty` | 空 | 卡槽／頭像槽 |
| `sortie.slot.none` | 不派 | 參謀／後勤第一項 |
| `sortie.slot.pick` | 點下面的人放進來 | 選取槽提示 |
| `sortie.badge.new` | NEW | 角標 |
| `sortie.badge.counter` | 剋制 | 盾牌徽提示 |
| `sortie.row.hint` | 左右滑動看更多武將 | 底列提示 |
| `sortie.swap.notice` | {0} 和 {1} 對調了 | |
| `sortie.block.lowVitality` | 精力不足 | §10.2 全表共 7 鍵：`sortie.block.<reason>` |
| `sortie.block.occupied` / `onHallMission` / `inNurture` / `notGraduated` / `captive` / `retiredMentor` | 見 §10.2 | 各附 `.fix` 後綴一句解決提示 |
| `sortie.best.button` | 一鍵最佳陣容 | |
| `sortie.best.undo` | 復原 | |
| `sortie.best.disabled.tutorial` | 教學戰不用排，直接出征 | |
| `sortie.best.newNotPicked` | 新將 {0} 沒上：{1} | 理由 `{1}` 取下兩鍵 |
| `prebattle.reason.counter.unit` | {0} 能剋制對方的 {1} | 新增 |
| `prebattle.reason.counter.skill` | {0} 的技能能剋制對方 {1} | 新增 |
| `prebattle.reason.fallback.power` | 沒有能剋制的，派戰力最高的 {0} | 新增 |
| `sortie.preset.save` / `sortie.preset.apply` | 儲存為預設／套用預設 | |
| `sortie.preset.invalid` | {0} 現在不能出戰，已空出來 | 失效置空 |
| `sortie.invite.button` | 邀請援軍 | 右上鈕 |
| `sortie.invite.tab.ally` / `sortie.invite.tab.friend` | 盟軍／好友 | 頁籤 |
| `sortie.invite.send` | 邀請 | |
| `sortie.invite.pending` | 邀請中… | |
| `sortie.invite.accepted` | {0} 答應來幫忙 | |
| `sortie.invite.refused` | {0} 婉拒了 | 理由走盟軍規格台詞 |
| `sortie.invite.superseded` | 已有人先到，不必來了 | 沿用盟軍規格 |
| `sortie.invite.none` | 沒人來幫忙，自己上吧 | 無人響應，照常開戰 |
| `sortie.invite.locked.tutorial` | 教學戰不用請人 | |
| `sortie.invite.locked.chosen` | 本場已有援軍 | 另一頁籤灰 |
| `sortie.invite.arrive` | 第 {0} 回合到場 | 預告 |
| `sortie.invite.friend.stale` | 舊資料 | 好友快照過期標 |
| `sortie.invite.friend.limit` | 今天借太多次了，明天再來 | `friendLendDailyMax` |
| `sortie.invite.cooldown` | 冷卻中，還要 {0} 季 | 沿用盟軍 |
| `sortie.invite.cancel` | 取消邀請 | |

- 已存在的 `sortie.*`、`prebattle.*` 鍵不改名；新增鍵放在各語系檔對應區段尾端。
- `ja` 與 `zh-CN` 由 `ui-i18n-localize` 流程補，保留 `{0}` 佔位符；寬度風險重點：底列原因短語與按鈕（812x375）。
- 盟軍／好友的拒絕與兩難台詞不在本表，歸 doc_spec_1596 §8 與卡 C。

## 15. 驗收清單

**功能**
1. 非首戰按「出征」→ 先開編制視窗；確認後進模式彈窗；模式彈窗返回不重開編制；打完戰回大廳旗標歸零（下一戰會再開）。
2. 教學戰：視窗照開、主將鎖定、邀請鈕灰且有原因、一鍵陣容可用。
3. 關卡指定主將：顯示鎖頭與白話原因；一鍵陣容不換主將。
4. **抽到一位轉蛋新將後開視窗：新將出現在底列最前，標 NEW；若不可出戰，格上有原因文字（精力低／占用／未畢業…）。**
5. 一鍵最佳陣容：敵方有可剋制者時，優先派剋制者並顯示理由；沒有時派戰力最高；轉蛋新將可被選為候選（以固定存檔快照單元測試驗證）；可復原。
6. 參謀／後勤改頭像選擇：第一格永遠是「不派」；預覽加成數字正確；同血統／重複職位被拒並顯示原因。
7. 儲存預設／套用預設：失效欄位置空並顯示原因，不自動替補。
8. 邀請援軍：盟軍／好友二選一；一場一位；第一個答應者生效；無人響應仍可開戰；極速決戰不開彈層；教學戰灰掉。
9. 盟軍第 2 回合自動到場；好友援軍同；援軍不佔卡槽、部署點數、精銳上限。
10. 好友援軍不需好友在線；快照過期標「舊資料」；每日借用上限生效。
11. 不碰戰場核心規則（五路對撞、小兵同路正面、單挑、勝負）的差異檢查為零。

**畫面與效能**
12. 812x375 與 1920x1080 截圖：版面不重疊、所有可點區 ≥ 48px（812x375）、文字不被截斷、底列可橫滑且露出半格提示。
13. 持有 100 位武將時底列節點數固定（≤ 可視格＋2）；捲動不新建節點；視窗關閉後頭像引用釋放。
14. 四語（zh-TW／zh-CN／en／ja）切換不破版；`node tools_node/i18n-four-locale-check.js` 通過。
15. 性別框色：女粉紅、男淺藍；兵種符號與戰場同一套。

**測試**
16. `npx tsc -p tsconfig.test.json --noEmit` 錯誤數 0；`tests/run-cli.ts` 單元測試通過；compute-gate standard 通過。

## 16. 邊界情況

- 名冊只有一位可出戰武將：一鍵陣容仍可用（主將＝他、其餘空），提示「人手不夠，剩下的空著」。
- 名冊空或資料未載入：視窗顯示原因，出征鈕仍沿用現行行為（不卡死主線）。
- 玩家先邀請盟軍、答應後又想改邀好友：先「取消邀請」才可切換（§11.4）。
- 邀請彈層開啟中名冊或盟約改變（例如盟友被滅）：列表即時重算，已送出的邀請維持原狀態。
- 好友快照格式版本不符：該好友灰掉並註明「資料太舊，請對方上線更新」。
- 底列有大量不可出戰者：預設折疊「不可出戰」區，只露一行「還有 N 位暫時不能出戰（點開看原因）」，避免洗版；NEW 且不可出戰者永遠不折疊。

## 17. 開放項目（待對齊，非阻擋）

1. doc_spec_1596 §7.1／§7.3 的「邀請入口在戰鬥畫面底部列」與本部 §11.2「改在編制視窗」需該規格負責者確認（總 PM 已在 12/09 裁決盟軍規格；本部以使用者 12/09 晚裁決為準）。
2. 「卡槽帶隊武將」是否為新增資料欄，需戰場專家與虎符系統確認（§8.2-6）；未定前畫面只顯示。
3. 好友名單的線上來源（伺服器 API）尚未存在；單機版以本機 adapter 與離線快照先行，與共用 base「單機版也走 API」裁決對齊。
4. 所有數值（`counterUnitWeight`、`counterSkillWeight`、`newBadgeSeasons`、`allyArriveTurn`、`friendSnapshotMaxAgeDays`、`friendLendCooldownSeasons`、`friendLendDailyMax`）皆暫定，放 JSON，可逆。
