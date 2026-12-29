# 換存檔驗收判定表（r41 修正）

基準：修前＝d07f168715；修後＝分支 cloud/r41-swapacc-fix（補丁 $S/out/fx/r41-swapacc-fix.patch，相對 d07f168715）。
舊版代理＝d485a21e5e（v65）。131458dc39＝r13+r14 底版，樣本產出版。

## 一、五項結果（驗收腳本 tools_node/cloud-sim/accept.sh；產物 $WORK/runs/<版本>/summary.md）

| 項目 | 修前 d07f168715 | 修後 |
|---|---|---|
| ①舊存檔讀入（相對舊版無新增） | 綠 | 綠（21/21） |
| ②存→讀→存往返 | 綠 | 綠（21/21） |
| ③同機換局／換存檔／換帳號 | 紅：換局 2 組殘留 `resources.firstBattleCleared` | 綠：換局 8/8 相同（同局回溯 2 組已知） |
| ④新存檔給舊版(v65)讀 | 綠（21/21 能開，丟欄 0） | 綠（21/21） |
| ⑤送雲端前拿掉欄位 | 綠（未拿掉 0 鍵） | 綠（未拿掉 0 鍵） |

## 二、①三條逐條判定（同一份舊存檔，d485a21e5e 與 131458dc39 各讀一次）

| 項 | 判定 | 證據 |
|---|---|---|
| (a) firstYearRework 標記 | 舊版就有，列為已知 | 輸入 v65 樣本已含 `firstYearRework: true`；d485a21e5e 與 131458dc39 讀出都保留為 true；v64 樣本兩版都不寫出。r41 沒有新增。 |
| (b) 關閉自動存檔仍改寫 ls:ucuf.player-roster、ls:OFFLINE_ACTION_LOGS | 舊版就有，列為已知 | 兩版 autosave=off 讀入：player.save 內容不變；寫入鍵相同（v65-start：lsdel:OFFLINE_ACTION_LOGS、ls:ucuf.player-roster；v64-late：ls:ucuf.player-roster、ls:OFFLINE_ACTION_LOGS）。腳本改為「相對舊版無新增寫入」才算紅。 |
| (c) fu-shou→fu-tong | 既定改名，加入允許清單並註明（不計紅） | r41（131458dc39）才改名；v65 不改名。依據 FuMergeMigration.ts:18-22（VALUE_MAP）、:340-359（asTong：數值平移、戰法換成傅彤的、原戰法收進已學）、:364-383（mergeRoster：名冊順序變動）。check_load.py 的 RENAMES、RENAME_ALLOW 逐條列出；只允許這些規則的差異。 |

## 三、③ 紅的根因與修法

- 不是「缺欄位沿用」。v65-start 樣本的 `resources.firstBattleCleared` 是顯式 `false`。
- 根因：GameSession.ts applySnapshot 的 `this._firstBattleCleared = this._firstBattleCleared || normalizeFlag(...)`（同形還有 `_firstBattleTicketGranted`）。`||` 不看欄位是否存在，也不看是不是同一局，上一局的 true 就被留住。
- 缺欄位→回預設 不夠：樣本是顯式 false，且 PROG-2-11004 的「戰後存檔還沒寫完、讀到戰前舊檔不可洗回 false」正是靠這個 `||`。因此改為以 npcPlayerId 判同局：同局才沿用，換局以讀入的存檔為準。
- 全欄掃描（一次掃出，腳本：tools_node/cloud-sim/scan 規則同 swap.ts seq 模式）：A＝Y10S1（36 季真實長跑，欄位大多已填）→ B＝開局存檔裁成最小欄位集（剔除非核心頂層欄，留 20 個；可載入，errors=0）。mem 差異只有兩欄：
  1. resources.firstBattleCleared（False→True）
  2. resources.firstBattleTicketGranted（缺→True）
  Y3S1→開局、Y10S1→開局（同局）結果相同。以上兩欄即「缺欄或 false 時沿用上一局記憶」的全部項目；其餘 applySnapshot 內 `this._x` 右側引用都是讀入時重設或 normalize。
- 已知殘留（不計紅）：同一局（同 npcPlayerId）讀較舊的同局存檔，仍保留已打贏的首戰旗標。這與 PROG-2-11004 的設計無法區分（兩者都是「較舊的同局快照」），所以列為已知。③ 的判定：換局必須與單獨讀入相同（紅）；同局回溯列為已知（不計紅）。

## 四、測試

- 修前紅測試：tests/StreetUnlockAfterFirstBattle.test.ts 新案例「讀進另一局的存檔…」→ FAIL「另一局沒打過首戰，旗標不可被上一局洗成 true」（修前）。
- 修後：同一檔 6 案例全綠（含 PROG-2-11004 既有案例）。
- tsc -p tsconfig.test.json：exit 0。
- 全套（修後最終狀態，I18N_BASE_REF=d07f168715 timeout 1200 npm run -s test:unit）：ALL PASS 25560 passed, 5 skipped，exit 0。

## 五、樣本來源

| 版本 | 檔 | 來源與說明 |
|---|---|---|
| d485a21e5e（v65） | 開局／Y3S1／Y10S1 | 固定種子 seed=1，tools_node/cloud-sim/gen-samples.ts 長跑，經該版 PlayerSaveService 落盤（MemoryStorageAdapter 攔截寫入）。倉庫內只放開局：tools_node/cloud-sim/samples/d485a21e5e/fresh.json；Y3S1、Y10S1 由產生腳本重產（scratchpad：$S/out/fx/gensamples/d485a21e5e/） |
| 131458dc39 | 開局／Y3S1／Y10S1 | 同上，tools_node/cloud-sim/samples/131458dc39/fresh.json；Y3S1、Y10S1：$S/out/fx/gensamples/131458dc39/ |
| v48、v49 | 查不到 | `git log --grep` 找不到 v48、v49 的版本提交（ec5643f078 只有「v49 實測」字樣）；倉庫與 scratchpad 無 v48／v49 命名檔 |
| 既有真實存檔（不造假） | y01/y05/y10（797ab87c35 產出，$S/out/long/saves）、v64/v65（$S/out/u66b/saves） | accept.sh 的 LONG_SAVES、UB_SAVES |

注意：第 3 年為 Y3S1（累計第 8 季）；既有真存檔中沒有第 3 年樣本（最近為 Y2S3）。
