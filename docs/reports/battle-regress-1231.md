# 戰鬥回歸：131458dc39 對 235f2a6e09（開關全關）

範圍：基準 131458dc39（整合組底）對 origin/cloud/v66-r38 的 235f2a6e09。兩邊都只讀、不改遊戲程式。

## 1. 戰鬥相關差異清單（15 檔，+513／-42）

| 檔案 | 改了什麼 | 開關（預設） | 修錯或行為改變 |
|---|---|---|---|
| battle/controllers/BattleController.ts | 統軍乘數接入，部署小兵時乘入 | `?troopCommand=1`（關） | 開關關時乘數為 1，行為不變 |
| battle/runtime/BattleUnitSpawner.ts | 新增 `commanded` 選項，乘數不為 1 才改數值 | 經由 troopCommand（關） | 同上 |
| battle/shared/TroopCommandInputs.ts（新） | 統軍輸入組裝（純函式） | 只在 troopCommand 開時呼叫 | 無行為 |
| battle/views/BattleSceneLoader.ts | 敵將與內建武將加 `troopInput`；個人出征用 `runtimeEncounter` | 加 troopInput 無開關；runtimeEncounter 經 personalSortie | 行為改變（無開關）：只多一個欄位，模擬無差異 |
| battle/views/BattleScene.ts | `onReplay` 改回傳 Promise；個人出征不可重打 | 個人出征（`?personalSortie=1`，關） | 行為改變（無開關）：重打錯誤改由橋接層接手 |
| battle/views/BattleSceneFlow.ts | 刪除未用的 `onReplay` | 無 | 修錯（死碼搬移） |
| battle/views/BattleUIBridge.ts | 重打錯誤捕捉、二選一裝備窗、徽章接線 | `?gearDrop=1`、`?mount=1`、`?gearLook=1`（皆關） | 行為改變（無開關）：重打失敗會 catch 後顯示提示 |
| battle/views/UnitRenderer.ts、GeneralMountBadge.ts（新）、GeneralWeaponBadge.ts（新） | 坐騎與武器顯示 | `?mount=1`、`?gearLook=1`（皆關） | 開關關時不顯示，無行為 |
| battle/shared/BattleLogLabel.ts | 虎符部隊名走譯文 | 無 | 顯示用，無數值影響 |
| ui/components/BattleLogComposite.ts | 設定窗載入失敗加 catch 與 toast | 無 | 修錯 |
| core/systems/BattleGearDrop.ts（新） | 打仗掉落二選一規則 | `?gearDrop=1`（關） | 無（開關關不會呼叫） |
| core/systems/BattleRoster.ts | 新增 `abducted`／`instructor` 不可出戰；戰績缺欄位補 0 | 前兩者靠 openingStory／powFour 傳入（空清單＝關） | 修錯：戰績 NaN（`ec4553b967`）；出戰規則無開關但清單空時不變 |
| shared/BattleEntryParams.ts | 新增型別欄位（PersonalSortieRef、runtimeEncounter、worldCampaign） | 無 | 只有型別，無行為 |
| ui/coreux/BattleResult*（Layout、Model、Page、Wire） | 結算頁顯示（未逐檔細讀） | 無 | 以 `--stat` 看，屬 UI |

## 2. 開關全關的一致性（headless 模擬）

- 工具：`tools_node/cloud-sim/battle-share.ts`（既有量具，複製進兩個 worktree 執行，未改內容）。
- 名冊快照：`exp1231/roster-strong.json`（scratchpad 既有檔）。
- 關卡 4 個（encounter-001、theme-canyon-wakou、theme-flood-fancheng、theme-ambush-bowang）× 模式 3（slow、guided、auto）× 每組 5 場，共 60 場，兩邊各 60 場。
- 結果：**60 場全部一致**（勝負、回合、殘存單位數、部署數、各亂數來源呼叫次數、彙總行）。無 nosort、無 consoleErr、無未完成。
- 覆蓋：攻（slow／guided）、委任（auto 代打）、單挑（系統自動應答）。未覆蓋：守城（本次關卡未含守方戰）與撤退（量具無此路徑）。
- 限制：掉落與結算不在量具內（`battle-share` 只跑戰場）；殘血以「殘存單位數」代替 HP 總量。
- 開關開（`?troopCommand=1`）的差異未在本次範圍內，未驗證。

## 3. 不一致來源

無不一致，故無須歸因。

## 4. 產出

- 比對腳本：`tools_node/cloud-sim/battle-regress-131458-235f2a6e09.ts`（執行指令見檔頭；需要 `ROSTER` 指向名冊快照）
- 原始輸出與 diff：`scratch/battle-regress-131458-235f2a6e09/`（A-*.txt、B-*.txt、diff.txt）
- 本報告：`docs/reports/battle-regress-1231.md`
