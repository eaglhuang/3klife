<!-- doc_id: doc_ui_register_v0 -->
# UI 登記冊

## 新手開場八項（最優先）

1. ①少年三選一字約 8px。
2. ②資源教學五種對三種（定：只教畫面上的三種，其餘首次出現時教）。
3. ③十連結果按鈕壓卡片。
4. ④開場紅鈕／深棕補給／俘虜頁空白統一白瓷。
5. ⑤趙雲提示被每日補給蓋住。
6. ⑥糧草數字先後顛倒。
7. ⑦引號斷行、紅標壓字。
8. ⑧以截圖 mailbox cloud-qa 為準（樣稿①④已出；③⑤⑥⑦ UI 製作組）。

### 新手開場追加（2026-12-26）

9. 十連開獎演出（最優先）。
10. 戰爭威脅／聯姻提議彈窗。
11. 天下名門榜與季度戰報直版。
12. 橫拿出征子選單與前往鈕過小。

## 最該先改的 10 頁（2026-12-25，依實拍與程式；拿掉功能一律只是建議，待使用者同意）

| 序 | 頁面（列） | 問題 | 具體改法 | 主責組 | 按鈕合併／拿掉（建議） |
|---|---|---|---|---|---|
| 1 | 底列子功能選單：出征／武將／任務／培育（R033；另含商城） | 使用者抱怨：第二層跟第一層大廳的風格、材質不一致。現況是底部一排深棕小框，蓋住任務鈕與紅點，鎖住的項目兩行小字；武將類最多 7 顆 | 四類共用一套第二層：白瓷釉＋細金邊，照 submenu-1225/hub-v2「可下滑據點場景」草圖；返回固定左下；每段一顆大牌、狀態一行、紅點；鎖定項收到最後。先給使用者確認再做 | 大廳組 | 傭兵結義併結緣；英靈、榮譽牆、道場總覽收「更多」；洪戰併進戰場頁分頁；內政類的招賢館併傭兵招募入口（未確認資料是否相同）；培育的支援卡併學府 |
| 2 | 武將詳情的「更多」三個舊頁（派工未列頁名；底列子選單仍排第 1） | 固定 1920×1080，直拿只剩約 211px 高、字 5～6px，玩家看不懂 | 整頁重排成直橫兩版：可捲動、字≥12、按鈕≥44、返回左下 | 學府組 | 原第 10「武將詳情」併入此條：右側收成「資料／技能／關係／更多」、底列主鈕「升星」不動、「故事」併資料、「送禮」併關係；個人能力大數字保留 |
| 3 | 季度戰報（直拿是橫版縮小、字 6～7px）與三國小報 | 直拿是橫版縮小、字 6～7px | 季度戰報與三國小報做成同一套；戰報之後改進信箱不自動跳 | 未確認 | 無 |
| 4 | 生活圈聊天頁（R168） | 舊深棕；「找人」浮鈕蓋住第二顆回話鈕（條18）；「離開」在右上（條3）；左側頭像欄佔掉畫面 | 改白瓷對話框＋大半身立繪；回話鈕 2～3 顆滿寬、全部在找人鈕上方，或本頁把找人鈕移到頂列（使用者要求每頁都要有找人鈕，不拿掉）；返回改左下 | 生活圈組 | 上下箭頭拿掉改直接滑；「閒聊」與圓鈕「聊天」只留一條進入路徑 |
| 5 | 送禮小窗（R169） | 深藍黑小框、列高約 20 css px（條4）；沒有收禮人頭像名字；空的時候只寫「目前沒有」（條19） | 換共用彈窗元件；頂部收禮人頭像＋名字；每件作品一張卡（圖、名、喜歡程度），列高 ≥127 設計 px；空狀態加主鈕「去做一件」；開著時需求面板與事件卡先收起 | 生活圈組 | 大街、人生檔案、武將詳情、欠薪安撫四處改用同一個小窗 |
| 6 | 學府期末加點視窗（R171） | 舊棕色自建面板（條14、17）；派工回報提示蓋住魅力列（現有 v40 實拍未拍到提示）；要逐下按＋分 146 點（條11） | 照「期末加點草圖-1225」與 UIUX 裁定：白瓷白卡五列、主鈕藍或金、「推薦分配」、長按連加與 +10、返回左下、開著時提示排隊、橫拿兩欄 | 學府組 | 「重來」降次要；不拿功能 |
| 7 | 出征編制兵種卡（R161） | 四張只有插圖加名字，看不出等階與稀有（條22） | 改用戰場標準虎符卡元件（等階框、星級、稀有光效）；預留卡變多時的橫滑與篩選；卡上標本場推薦／優勢／劣勢 | 戰場組 | 無 |
| 8 | 生活圈大街主畫面（R167） | 需求面板、事件卡、信封、三顆大鈕疊在一起，信封被蓋住（條18） | 需求面板收成頂列下一排小圖示，點了才展開；事件卡一次一張且避開信封；主鈕只留「找人」為藍 | 生活圈組 | 「我的作品」併進「更多」；需求面板預設收起 |
| 9 | 任務榜（R210；舊任務牆 R029） | 首年目標條蓋住資源列與分類籤（條7、18）；整頁舊深棕 | 目標條改放分類籤下方或收成左側小鈕；換白瓷系；返回左下 | 大廳組 | 右上關閉改左下返回；任務牆與任務榜只留一個入口 |
| 10 | 商城道具頁（R151 商城選購） | 舊棕色、圖示是單一大字、返回在左上（條3、14）；新版 ShopHomePage 有檔但未見引用 | 接上新版商城或舊頁換寶藍琉璃金；道具換正式圖示 | 未確認 | 商店、轉蛋合成一個「商城」分頁；R151、R152、ShopHomePage 只留一個入口 |

### 候補（原第 10 條，移出十頁）

| 序 | 頁面（列） | 問題 | 具體改法 | 主責組 | 按鈕合併／拿掉（建議） |
|---|---|---|---|---|---|
| 候 | 戰勝結算（R093） | 「戰利品」壓在框線上（條7）；道具用「軍糧木石」單字代圖；主將欄大片空白 | 標題移進框內；道具換圖示、數字跳動（條16）；主將與經驗並排 | 戰場組 | 主鈕維持「返回首頁」（裁定 d）；「戰報」縮成小鈕 |

實拍：1 N/local_6dd55677-4550-4196-81b7-35c99dbc1848/lobby-audit-1224/p412/01_出征.png；其餘見各列截圖欄。

## 說明

程式掃描產出並補齊中文名、進入方式等；查不到寫「未確認」。
N=`C:/Users/User/AppData/Local/Claude-Data/claude_pzs8sxrjxfjjc/side-session-notes/`。主責組依派工紀錄與領域推定，待總PM 確認。「怎麼進去」標「依子功能名對應」者未逐一追新舊版哪個開啟；R167 起的玩家路徑依檔頭註解、引用檔與名稱推定，未實機走過。審核：「退回」＝上表點名且看過實拍；目前沒有任何一列有直橫實拍蓋章，故無「通過」。

## 掃描規則

1. 畫面單元來源（一）：`assets/resources/ui-spec/screens/*.json`，頂層含 `uiId` 者為一列（共 146 列）。
2. 畫面單元來源（二）：同資料夾的聚合檔 `gacha-screen.json`、`support-card-screen.json` 的 `screens`、`popups` 條目，各為一列（共 10 列）。
3. 程式登記（三）：`assets/scripts/core/config/UIConfig.ts` 的 `UIID` 與 `[UIID.X]: { layer }` 表，若無同名 `uiId` 的版面 JSON，補一列（共 10 列）。
4. 排除（子元件）：`layouts/`、`fragments/`、`templates/`、`widgets/`、`content/`、`contracts/`、`skins/`、`proof/`、`recipes/`、`regions/`；sidecar 檔 `*.interaction` `*.local-tokens` `*.runtime-version` `*.tab-routing` `*.skin-variants` `*.runtime-route`；`.meta`。版面 JSON 只用來量按鈕、判斷直橫版，不單獨成列。
5. 怎麼進去：掃 `assets/scripts`（2935 個 .ts，排除 UIConfig.ts）含 uiId 或畫面 id 的檔數與首見路徑；另掃 ui-spec 內 `"target": "<id>"` 的版面 action 來源。皆無則「未確認」。
6. 按鈕數：版面 JSON 遞迴計 `type: "button"` 節點數。直版數取 `layoutPortrait` 所指檔。
7. 重複功能：與其他列共用同一 `layout` 檔者列為「同版面」；語意重複未能程式判定，留待查。
8. 標準不過項：依 `ui-ux-standard.md` 條文，程式只能判「按鈕 > 3」（條 9 提示）；其餘需實拍或人工，一律待查。
9. 測試：`tests/` 下 .ts/.js 檔內含 uiId、畫面 id 或版面名者算有；列出命中檔數。
10. 四語：版面字面 `text` 數＋相關腳本中文字面行數（粗判）。兩者皆 0 為「走鍵（程式判定）」；否則列出數字，需人工確認是否走翻譯鍵。
11. 主題歸類：依 uiId／畫面 id 的關鍵字規則（學府 → 抽卡商城 → 大地圖出巡 → 武將與寶物 → 戰場 → 生活圈 → 大廳與共用彈窗 → 其他），非人工判定；有疑者宜人工調整。
12. 名稱（中文）：依版面字面、聚合檔 title、腳本檔頭註解與識別名整理。

## 總數

- 總列數：**257**（畫面檔 146、聚合檔 10、UIConfig 補列 10、純程式建 91 列）
- 各主題：戰場 20、生活圈 30、學府 30、大廳與共用彈窗 23、武將與寶物 33、抽卡商城 18、大地圖出巡 7、其他 5
- 掃描檔數：ui-spec screens 148 個；scripts 2935 個；tests 2975 個。

## 戰場（20 列）

| 編號 | 名稱（中文） | 識別（id／uiId／層級） | 來源檔 | 怎麼進去 | 主責組 | 直拿圖 | 橫拿圖 | 按鈕數（橫／直） | 重複功能 | 標準不過項 | 測試（tests/） | 四語 | 審核狀態 | 審核版本 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| R001 | 行動指令列 | `action-command-screen`／`ActionCommandPanel`／Game | `screens/action-command-screen.json` | 腳本引用 10 檔（首見 assets/scripts/battle/views/BattleScene.ts） | 戰場組 | N/local_8bc3c992-b413-4577-892e-d200a7c5a80d/夜間包實拍-1224t/03戰場直390.png | N/local_8bc3c992-b413-4577-892e-d200a7c5a80d/夜間包實拍-1224t/04戰場橫812.png | 橫 4 | 未確認 | 條9（按鈕 4） | 有（5 檔） | 未全走鍵：版面字面 3、腳本中文字面行 133 | 未審 | — |
| R002 | 戰鬥 HUD | `battle-hud-screen`／- | `screens/battle-hud-screen.json` | 腳本引用 4 檔（首見 assets/scripts/core/systems/FortressBarView.ts） | 戰場組 | N/local_8bc3c992-b413-4577-892e-d200a7c5a80d/夜間包實拍-1224t/03戰場直390.png | N/local_8bc3c992-b413-4577-892e-d200a7c5a80d/夜間包實拍-1224t/04戰場橫812.png | 橫 2 | 未確認 | 未確認 | 有（7 檔） | 未全走鍵：版面字面 65、腳本中文字面行 50 | 未審 | — |
| R003 | 戰鬥日誌 | `battle-log-screen`／`BattleLog`／Game | `screens/battle-log-screen.json` | 腳本引用 29 檔（首見 assets/scripts/battle/shared/BattleLogLabel.ts） | 戰場組 | N/local_8bc3c992-b413-4577-892e-d200a7c5a80d/夜間包實拍-1224t/13戰鬥日誌直.png | N/local_8bc3c992-b413-4577-892e-d200a7c5a80d/夜間包實拍-1224t/14戰鬥日誌橫.png | 橫 7 | 未確認 | 條9（按鈕 7） | 有（20 檔） | 未全走鍵：版面字面 1、腳本中文字面行 358 | 未審 | — |
| R004 | 戰場操作指引 | `battle-operation-guide-screen`／- | `screens/battle-operation-guide-screen.json` | 腳本引用 1 檔（首見 assets/scripts/ui/components/BattleScenePanel.ts） | 戰場組 | N/local_8bc3c992-b413-4577-892e-d200a7c5a80d/夜間包實拍-1224t/11問號說明直.png | N/local_8bc3c992-b413-4577-892e-d200a7c5a80d/夜間包實拍-1224t/12問號說明橫.png | 橫 5 | 未確認 | 條9（按鈕 5） | 有（3 檔） | 未全走鍵：版面字面 5、腳本中文字面行 9 | 未審 | — |
| R005 | 戰報 | `battle-review-screen`／`BattleReviewPanel`／Popup | `screens/battle-review-screen.json` | 腳本引用 1 檔（首見 assets/scripts/ui/scenes/LobbyScene.ts） | 戰場組 | N/local_8bc3c992-b413-4577-892e-d200a7c5a80d/夜間包實拍-1224t/18詳細戰報直.png | N/local_8bc3c992-b413-4577-892e-d200a7c5a80d/1225a實拍/L3詳細戰報橫.png | 橫 3 | 戰果／戰報另有新版頁 | 未確認 | 有（1 檔） | 未全走鍵：版面字面 4、腳本中文字面行 234 | 未審 | — |
| R006 | 戰場主場景 | `battle-scene-main`／`BattleScenePanel`／Game | `screens/battle-scene-main.json` | 腳本引用 7 檔（首見 assets/scripts/battle/views/BattleScene.ts） | 戰場組 | 無實拍 | 無實拍 | 未確認 | 未確認 | 未確認 | 有（5 檔） | 未全走鍵：版面字面 0、腳本中文字面行 167 | 未審 | — |
| R007 | 戰鬥設定 | `battle-settings-screen`／`BattleSettings`／Popup | `screens/battle-settings-screen.json` | 腳本引用 41 檔（首見 assets/scripts/battle/views/AttackVfxPlayer.ts） | 戰場組 | 無實拍 | 無實拍 | 橫 7 | 未確認 | 條9（按鈕 7） | 有（7 檔） | 未全走鍵：版面字面 8、腳本中文字面行 399 | 未審 | — |
| R008 | 部署列 | `deploy-panel-screen`／`DeployPanel`／Game | `screens/deploy-panel-screen.json` | 腳本引用 11 檔（首見 assets/scripts/battle/views/BattleScene.ts） | 戰場組 | 無實拍 | 無實拍 | 橫 0 | 未確認 | 未確認 | 有（3 檔） | 未全走鍵：版面字面 0、腳本中文字面行 154 | 未審 | — |
| R009 | 單挑邀請彈窗 | `duel-challenge-screen`／`DuelChallenge`／Popup | `screens/duel-challenge-screen.json` | 腳本引用 13 檔（首見 assets/scripts/battle/controllers/BattleController.ts） | 戰場組 | 無實拍 | 無實拍 | 橫 2 | 未確認 | 未確認 | 有（11 檔） | 未全走鍵：版面字面 0、腳本中文字面行 219 | 未審 | — |
| R010 | 敵軍行動中提示 | `enemy-thinking-screen`／`EnemyThinking`／System | `screens/enemy-thinking-screen.json` | 腳本引用 7 檔（首見 assets/scripts/battle/views/BattleUIBridge.ts） | 戰場組 | 無實拍 | 無實拍 | 橫 0 | 未確認 | 未確認 | 有（12 檔） | 未全走鍵：版面字面 1、腳本中文字面行 162 | 未審 | — |
| R011 | 尚未部署提示 | `need-deploy-hint-screen`／`NeedDeployHint`／System | `screens/need-deploy-hint-screen.json` | 腳本引用 8 檔（首見 assets/scripts/battle/views/TurnFlowManager.ts） | 戰場組 | 無實拍 | 無實拍 | 橫 0 | 未確認 | 未確認 | 有（3 檔） | 未全走鍵：版面字面 1、腳本中文字面行 109 | 未審 | — |
| R012 | 網路狀態 | `network-status-screen`／`NetworkStatus`／Game | `screens/network-status-screen.json` | 腳本引用 6 檔（首見 assets/scripts/core/config/UIConfig.ts） | 戰場組 | 無實拍 | 無實拍 | 橫 0 | 未確認 | 未確認 | 有（2 檔） | 未全走鍵：版面字面 0、腳本中文字面行 236 | 未審 | — |
| R013 | 軍師能量條（鼓舞） | `strategist-hud-screen`／`StrategistHud`／Game | `screens/strategist-hud-screen.json` | 腳本引用 15 檔（首見 assets/scripts/battle/models/BattleState.ts） | 戰場組 | 無實拍 | 無實拍 | 橫 0 | 未確認 | 未確認 | 有（15 檔） | 未全走鍵：版面字面 0、腳本中文字面行 279 | 未審 | — |
| R014 | 虎符詳情 | `tiger-tally-detail-panel-screen`／`TigerTallyDetailPanel`／Game | `screens/tiger-tally-detail-panel-screen.json` | 腳本引用 2 檔（首見 assets/scripts/core/config/UIConfig.ts） | 戰場組 | 無實拍 | 無實拍 | 橫 1 | 未確認 | 未確認 | 無 | 未全走鍵：版面字面 5、腳本中文字面行 9 | 未審 | — |
| R015 | 虎符總覽 | `tiger-tally-screen`／`TigerTallyPanel`／Game | `screens/tiger-tally-screen.json` | 腳本引用 7 檔（首見 assets/scripts/battle/views/BattleScene.ts） | 戰場組 | N/local_8bc3c992-b413-4577-892e-d200a7c5a80d/夜間包實拍-1224u/04虎符總覽直.png | 無實拍 | 橫 4 | 未確認 | 條9（按鈕 4） | 有（4 檔） | 未全走鍵：版面字面 0、腳本中文字面行 102 | 未審 | — |
| R016 | 回合橫幅 | `turn-banner-screen`／`TurnBanner`／System | `screens/turn-banner-screen.json` | 腳本引用 10 檔（首見 assets/scripts/battle/shared/BattleBannerSlot.ts） | 戰場組 | 無實拍 | 無實拍 | 橫 0 | 未確認 | 未確認 | 有（14 檔） | 未全走鍵：版面字面 0、腳本中文字面行 208 | 未審 | — |
| R017 | 選擇奧義彈窗 | `ultimate-select-popup-screen`／`UltimateSelectPopup`／Popup | `screens/ultimate-select-popup-screen.json` | 腳本引用 3 檔（首見 assets/scripts/ui/components/ActionCommandComposite.ts） | 戰場組 | N/local_8bc3c992-b413-4577-892e-d200a7c5a80d/夜間包實拍-1224t/16選擇奧義直.png | N/local_8bc3c992-b413-4577-892e-d200a7c5a80d/夜間包實拍-1224t/17選擇奧義橫.png | 橫 1 | 未確認 | 未確認 | 有（3 檔） | 未全走鍵：版面字面 1、腳本中文字面行 18 | 未審 | — |
| R018 | 單位資訊面板 | `unit-info-panel-screen`／`UnitInfoPanel`／Game | `screens/unit-info-panel-screen.json` | 腳本引用 8 檔（首見 assets/scripts/battle/views/BattleScene.ts） | 戰場組 | 無實拍 | 無實拍 | 橫 1 | 未確認 | 未確認 | 無 | 未全走鍵：版面字面 0、腳本中文字面行 109 | 未審 | — |
| R019 | 戰鬥 HUD（程式登記） | `(程式登記 UIID.BattleHUD)`／`BattleHUD`／Game | `core/config/UIConfig.ts` | 腳本引用 16 檔（首見 assets/scripts/battle/views/BattleScene.ts） | 戰場組 | 無實拍 | 無實拍 | 未確認 | 與 R002 同名 HUD | 未確認 | 有（16 檔） | 未全走鍵：版面字面 0、腳本中文字面行 230 | 未審 | — |
| R020 | 戰鬥日誌面板（程式登記） | `(程式登記 UIID.BattleLogPanel)`／`BattleLogPanel`／Game | `core/config/UIConfig.ts` | 腳本引用 10 檔（首見 assets/scripts/battle/views/BattleScene.ts） | 戰場組 | 無實拍 | 無實拍 | 未確認 | 與 R003 同為戰鬥日誌 | 未確認 | 有（4 檔） | 未全走鍵：版面字面 0、腳本中文字面行 128 | 未審 | — |

## 生活圈（30 列）

| 編號 | 名稱（中文） | 識別（id／uiId／層級） | 來源檔 | 怎麼進去 | 主責組 | 直拿圖 | 橫拿圖 | 按鈕數（橫／直） | 重複功能 | 標準不過項 | 測試（tests/） | 四語 | 審核狀態 | 審核版本 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| R021 | 結緣提親 | `bonding-proposal-screen`／`BondingProposal`／Popup | `screens/bonding-proposal-screen.json` | 腳本引用 8 檔（首見 assets/scripts/core/life/LifeMarriage.ts） | 未確認 | 無實拍 | 無實拍 | 橫 5 | 未確認 | 條9（按鈕 5） | 有（4 檔） | 未全走鍵：版面字面 7、腳本中文字面行 336 | 未審 | — |
| R022 | 結緣配置 | `bonding-setup-screen`／`BondingSetup`／Popup | `screens/bonding-setup-screen.json` | 大廳›武將›結緣（依子功能名對應）；腳本引用 12 檔（首見 assets/scripts/core/models/GeneralUnit.ts） | 未確認 | 無實拍 | 無實拍 | 橫 18 / 直 18 | 未確認 | 條9（按鈕 18） | 有（35 檔） | 未全走鍵：版面字面 48、腳本中文字面行 350 | 未審 | — |
| R023 | 祠堂 | `clan-shrine-screen`／`ClanShrine`／Popup | `screens/clan-shrine-screen.json` | 大廳›培育›祠堂（依子功能名對應）；腳本引用 6 檔（首見 assets/scripts/core/systems/ChildUnveiling.ts） | 未確認 | 無實拍 | 無實拍 | 橫 6 / 直 6 | 未確認 | 條9（按鈕 6） | 有（5 檔） | 未全走鍵：版面字面 14、腳本中文字面行 266 | 未審 | — |
| R024 | 三國日報 | `daily-report-screen`／`DailyReportPanel`／Popup | `screens/daily-report-screen.json` | 未確認 | 未確認 | 無實拍 | 無實拍 | 橫 3 | 日報與派人新頁 DailyDispatchPage | 未確認 | 無 | 未全走鍵：版面字面 6、腳本中文字面行 0 | 未審 | — |
| R025 | 女兒及笄 | `daughter-route-screen`／`DaughterRoutePopup`／Popup | `screens/daughter-route-screen.json` | 腳本引用 2 檔（首見 assets/scripts/ui/core/DaughterRoutePopupController.ts） | 未確認 | 無實拍 | 無實拍 | 橫 6 | 未確認 | 條9（按鈕 6） | 有（1 檔） | 未全走鍵：版面字面 8、腳本中文字面行 241 | 未審 | — |
| R026 | 內政 | `domestic-screen`／`Domestic`／Popup | `screens/domestic-screen.json` | 大廳›任務列›內政（依子功能名對應）；腳本引用 49 檔（首見 assets/scripts/core/managers/GameSession.ts） | 未確認 | 無實拍 | 無實拍 | 橫 21 / 直 21 | 未確認 | 條9（按鈕 21） | 有（50 檔） | 未全走鍵：版面字面 50、腳本中文字面行 878 | 未審 | — |
| R027 | 極限任務（天下征鋒） | `extreme-task-screen`／`ExtremeTaskPanel`／Popup | `screens/extreme-task-screen.json` | 腳本引用 2 檔（首見 assets/scripts/ui/core/ExtremeTaskPanelController.ts） | 未確認 | 無實拍 | 無實拍 | 橫 2 | 未確認 | 未確認 | 有（2 檔） | 未全走鍵：版面字面 7、腳本中文字面行 242 | 未審 | — |
| R028 | 太守府 | `governor-hall-screen`／`GovernorHall`／Popup | `screens/governor-hall-screen.json` | 大廳›任務列›太守府（依子功能名對應）；腳本引用 10 檔（首見 assets/scripts/core/managers/GameSession.ts） | 未確認 | 無實拍 | 無實拍 | 橫 2 | 新版 GovernorHallPage | 未確認 | 有（7 檔） | 未全走鍵：版面字面 2、腳本中文字面行 403 | 未審 | — |
| R029 | 任務牆 | `hall-board-screen`／`HallBoard`／Popup | `screens/hall-board-screen.json` | 大廳›任務列›任務牆（依子功能名對應）；腳本引用 18 檔（首見 assets/scripts/core/managers/GameSession.ts） | 未確認 | 無實拍 | 無實拍 | 橫 17 / 直 17 | 任務新畫面 MissionBoardScreen | 未確認 | 有（4 檔） | 未全走鍵：版面字面 38、腳本中文字面行 410 | 未審 | — |
| R030 | 名將登場展示 | `initial-showcase-screen`／`InitialShowcase`／Popup | `screens/initial-showcase-screen.json` | 腳本引用 5 檔（首見 assets/scripts/core/systems/InitialGeneralShowcase.ts） | 未確認 | 無實拍 | 無實拍 | 橫 1 / 直 1 | 未確認 | 未確認 | 有（1 檔） | 未全走鍵：版面字面 2、腳本中文字面行 278 | 未審 | — |
| R031 | 吃醋彈窗 | `jealousy-popup-screen`／`JealousyPopup`／Popup | `screens/jealousy-popup-screen.json` | 腳本引用 5 檔（首見 assets/scripts/core/systems/YearEndDefense.ts） | 未確認 | 無實拍 | 無實拍 | 橫 4 | 未確認 | 條9（按鈕 4） | 有（3 檔） | 未全走鍵：版面字面 2、腳本中文字面行 238 | 未審 | — |
| R032 | 開蒙禮 | `kaimeng-screen`／`Kaimeng`／Popup | `screens/kaimeng-screen.json` | 腳本引用 14 檔（首見 assets/scripts/core/managers/GameSession.ts） | 未確認 | 無實拍 | 無實拍 | 橫 9 | 未確認 | 條9（按鈕 9） | 有（9 檔） | 未全走鍵：版面字面 0、腳本中文字面行 330 | 未審 | — |
| R033 | 大廳城池主視覺（含底列子功能） | `lobby-city-hub-screen`／`LobbyCityHub`／Popup | `screens/lobby-city-hub-screen.json` | 大廳底列分類鈕（依子功能名對應）；腳本引用 7 檔（首見 assets/scripts/ui/core/LobbyCityHubController.ts） | 大廳組 | N/local_6dd55677-4550-4196-81b7-35c99dbc1848/lobby-audit-1224/p412/01_出征.png | N/local_6dd55677-4550-4196-81b7-35c99dbc1848/lobby-audit-1224/l892/01_出征.png | 橫 13 / 直 13 | 未確認 | 條8/9/14/18：子功能是一排舊樣式小框、蓋住任務鈕 | 有（13 檔） | 未全走鍵：版面字面 34、腳本中文字面行 271 | 退回 | 實拍1224 |
| R034 | 大廳季度列 | `lobby-season-hud-screen`／`LobbySeasonHud`／Popup | `screens/lobby-season-hud-screen.json` | 腳本引用 2 檔（首見 assets/scripts/ui/scenes/lobby/LobbySeasonHud.ts） | 未確認 | 無實拍 | 無實拍 | 橫 1 / 直 1 | 未確認 | 未確認 | 有（3 檔） | 未全走鍵：版面字面 5、腳本中文字面行 235 | 未審 | — |
| R035 | 名門求親 | `marriage-proposal-screen`／`MarriageProposalPopup`／Popup | `screens/marriage-proposal-screen.json` | 腳本引用 2 檔（首見 assets/scripts/ui/core/MarriageProposalPopupController.ts） | 未確認 | 無實拍 | 無實拍 | 橫 5 | 未確認 | 條9（按鈕 5） | 有（5 檔） | 未全走鍵：版面字面 6、腳本中文字面行 244 | 未審 | — |
| R036 | 結義堂 | `oath-hall-screen`／`OathHall`／Popup | `screens/oath-hall-screen.json` | 腳本引用 3 檔（首見 assets/scripts/ui/core/FullscreenPageGate.ts） | 未確認 | 無實拍 | 無實拍 | 橫 11 | 未確認 | 條9（按鈕 11） | 有（1 檔） | 未全走鍵：版面字面 12、腳本中文字面行 281 | 未審 | — |
| R037 | 開場劇情 | `opening-intro-screen`／`OpeningIntro`／Popup | `screens/opening-intro-screen.json` | 腳本引用 4 檔（首見 assets/scripts/ui/core/FullscreenPageGate.ts） | 未確認 | 無實拍 | 無實拍 | 橫 1 / 直 1 | 未確認 | 未確認 | 有（3 檔） | 未全走鍵：版面字面 2、腳本中文字面行 235 | 未審 | — |
| R038 | 開場信件 | `opening-letter-screen`／`OpeningLetter`／Popup | `screens/opening-letter-screen.json` | 腳本引用 9 檔（首見 assets/scripts/core/managers/GameSession.ts） | 未確認 | 無實拍 | 無實拍 | 橫 1 / 直 1 | 未確認 | 未確認 | 有（9 檔） | 未全走鍵：版面字面 2、腳本中文字面行 352 | 未審 | — |
| R039 | 開局邀約 | `opening-offer-screen`／`OpeningOffer`／Popup | `screens/opening-offer-screen.json` | 腳本引用 8 檔（首見 assets/scripts/core/managers/GameSession.ts） | 未確認 | 無實拍 | 無實拍 | 橫 2 / 直 2 | 未確認 | 未確認 | 有（4 檔） | 未全走鍵：版面字面 4、腳本中文字面行 347 | 未審 | — |
| R040 | 監獄列表 | `prison-cell-screen`／`PrisonCell`／Popup | `screens/prison-cell-screen.json` | 大廳›任務列›監獄（抓到首位俘虜後）（依子功能名對應）；腳本引用 7 檔（首見 assets/scripts/core/systems/PrisonCell.ts） | 未確認 | 無實拍 | 無實拍 | 橫 9 / 直 9 | 未確認 | 條9（按鈕 9） | 有（2 檔） | 未全走鍵：版面字面 1、腳本中文字面行 284 | 未審 | — |
| R041 | 監獄處置選擇 | `prison-choose-screen`／`PrisonChoose`／Popup | `screens/prison-choose-screen.json` | 腳本引用 1 檔（首見 assets/scripts/ui/core/PrisonChooseController.ts） | 未確認 | 無實拍 | 無實拍 | 橫 13 / 直 13 | 未確認 | 條9（按鈕 13） | 有（1 檔） | 未全走鍵：版面字面 8、腳本中文字面行 28 | 未審 | — |
| R042 | 俘虜處置四選一 | `prisoner-disposal-screen`／`PrisonerDisposal`／Popup | `screens/prisoner-disposal-screen.json` | 腳本引用 2 檔（首見 assets/scripts/ui/core/PrisonerDisposalController.ts） | 未確認 | 無實拍 | 無實拍 | 橫 8 / 直 8 | 未確認 | 條9（按鈕 8） | 有（3 檔） | 未全走鍵：版面字面 8、腳本中文字面行 273 | 未審 | — |
| R043 | 俘虜處置彈窗 | `prisoner-popup-screen`／`PrisonerPopup`／Popup | `screens/prisoner-popup-screen.json` | 腳本引用 6 檔（首見 assets/scripts/ui/core/FullscreenPageGate.ts） | 未確認 | 無實拍 | 無實拍 | 橫 8 | 未確認 | 條9（按鈕 8） | 有（6 檔） | 未全走鍵：版面字面 11、腳本中文字面行 286 | 未審 | — |
| R044 | 紅顏池展示 | `red-face-showcase-screen`／`RedFaceShowcase`／Popup | `screens/red-face-showcase-screen.json` | 腳本引用 6 檔（首見 assets/scripts/core/systems/RedFaceShowcase.ts） | 未確認 | 無實拍 | 無實拍 | 橫 9 / 直 9 | 未確認 | 條9（按鈕 9） | 有（4 檔） | 未全走鍵：版面字面 8、腳本中文字面行 260 | 未審 | — |
| R045 | 名士占卜 | `sage-oracle-screen`／`SageOracle`／Popup | `screens/sage-oracle-screen.json` | 腳本引用 4 檔（首見 assets/scripts/ui/core/FullscreenPageGate.ts） | 未確認 | 無實拍 | 無實拍 | 橫 7 | 未確認 | 條9（按鈕 7） | 有（4 檔） | 未全走鍵：版面字面 13、腳本中文字面行 286 | 未審 | — |
| R046 | 三國季報 | `season-chronicle-screen`／`SeasonChronicle`／Popup | `screens/season-chronicle-screen.json` | 腳本引用 12 檔（首見 assets/scripts/core/managers/GameSession.ts） | 天下大地圖組 | N/local_03120af9-ac62-46b8-9065-0c9ffbccd90e/今晚截圖-1222b/大地圖/直1-三國小報.png | 無實拍 | 橫 5 / 直 5 | 新版 ChroniclePage | 條9（按鈕 5） | 有（14 檔） | 未全走鍵：版面字面 2、腳本中文字面行 437 | 未審 | — |
| R047 | 季度事件 | `season-event-screen`／`SeasonEvent`／Popup | `screens/season-event-screen.json` | 腳本引用 27 檔（首見 assets/scripts/core/managers/GameSession.ts） | 未確認 | 無實拍 | 無實拍 | 橫 2 / 直 2 | 未確認 | 未確認 | 有（24 檔） | 未全走鍵：版面字面 0、腳本中文字面行 524 | 未審 | — |
| R048 | 季度戰報 | `season-report-screen`／`SeasonReport`／Popup | `screens/season-report-screen.json` | 腳本引用 18 檔（首見 assets/scripts/core/config/UIConfig.ts） | 天下大地圖組 | N/local_03120af9-ac62-46b8-9065-0c9ffbccd90e/今晚截圖-1222b/大地圖/直3-季度戰報.png | 無實拍 | 橫 2 | 新版 ChroniclePage | 未確認 | 有（17 檔） | 未全走鍵：版面字面 14、腳本中文字面行 348 | 未審 | — |
| R049 | 年終頒獎典禮 | `year-end-ceremony-screen`／`YearEndCeremony`／Popup | `screens/year-end-ceremony-screen.json` | 腳本引用 15 檔（首見 assets/scripts/core/managers/GameSession.ts） | 未確認 | 無實拍 | 無實拍 | 橫 2 | 新版 YearEndPages | 未確認 | 有（8 檔） | 未全走鍵：版面字面 2、腳本中文字面行 345 | 未審 | — |
| R050 | 年度總結 | `year-report-screen`／`YearReport`／Popup | `screens/year-report-screen.json` | 腳本引用 7 檔（首見 assets/scripts/core/managers/GameSession.ts） | 未確認 | 無實拍 | 無實拍 | 橫 1 | 新版 YearEndPages | 未確認 | 有（8 檔） | 未全走鍵：版面字面 6、腳本中文字面行 345 | 未審 | — |

## 學府（30 列）

| 編號 | 名稱（中文） | 識別（id／uiId／層級） | 來源檔 | 怎麼進去 | 主責組 | 直拿圖 | 橫拿圖 | 按鈕數（橫／直） | 重複功能 | 標準不過項 | 測試（tests/） | 四語 | 審核狀態 | 審核版本 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| R051 | 學府成就圖鑑 | `academy-achievement-panel-screen`／`AcademyAchievementPanel`／Popup | `screens/academy-achievement-panel-screen.json` | 腳本引用 2 檔（首見 assets/scripts/core/systems/nurture/AcademyAchievementPanelModel.ts） | 學府組 | 無實拍 | 無實拍 | 橫 0 | 未確認 | 未確認 | 有（1 檔） | 走鍵（程式判定：無中文字面） | 未審 | — |
| R052 | 結業典禮 | `academy-ceremony-screen`／`AcademyCeremony`／Popup | `screens/academy-ceremony-screen.json` | 腳本引用 8 檔（首見 assets/scripts/core/systems/nurture/AcademyCeremonyViewModel.ts） | 學府組 | 無實拍 | 無實拍 | 橫 1 | 未確認 | 未確認 | 有（3 檔） | 未全走鍵：版面字面 0、腳本中文字面行 44 | 未審 | — |
| R053 | 入學 | `academy-enroll-screen`／`AcademyEnroll`／Popup | `screens/academy-enroll-screen.json` | 大廳›培育›學府（依子功能名對應）；腳本引用 14 檔（首見 assets/scripts/core/managers/ServiceLoader.ts） | 學府組 | 無實拍 | 無實拍 | 橫 16 / 直 16 | 新版 AcademyEnrollPage | 條9（按鈕 16） | 有（10 檔） | 未全走鍵：版面字面 4、腳本中文字面行 346 | 未審 | — |
| R054 | 學府事件 | `academy-event-screen`／`AcademyEvent`／Popup | `screens/academy-event-screen.json` | 腳本引用 15 檔（首見 assets/scripts/core/systems/nurture/AcademyAchievements.ts） | 學府組 | 無實拍 | 無實拍 | 橫 6 | 新版 AcademyEventPage | 條9（按鈕 6） | 有（12 檔） | 未全走鍵：版面字面 1、腳本中文字面行 557 | 未審 | — |
| R055 | 結業因子抽取 | `academy-factordraw-screen`／`AcademyFactorDraw`／Popup | `screens/academy-factordraw-screen.json` | 腳本引用 4 檔（首見 assets/scripts/core/systems/nurture/AcademyFactorDrawView.ts） | 學府組 | 無實拍 | 無實拍 | 橫 1 | 未確認 | 未確認 | 有（3 檔） | 未全走鍵：版面字面 0、腳本中文字面行 2 | 未審 | — |
| R056 | 學府結業結果 | `academy-graduation-result-screen`／`AcademyGraduationResult`／Popup | `screens/academy-graduation-result-screen.json` | 腳本引用 7 檔（首見 assets/scripts/core/systems/nurture/AcademyGraduation.ts） | 學府組 | 無實拍 | 無實拍 | 橫 5 | 新版 AcademyGradResultPage | 條9（按鈕 5） | 有（3 檔） | 未全走鍵：版面字面 2、腳本中文字面行 278 | 未審 | — |
| R057 | 學府修業打斷彈窗 | `academy-interrupt-screen`／`AcademyInterrupt`／Popup | `screens/academy-interrupt-screen.json` | 腳本引用 10 檔（首見 assets/scripts/core/systems/nurture/AcademyTrainingEngine.ts） | 學府組 | 無實拍 | 無實拍 | 橫 4 / 直 4 | 未確認 | 條9（按鈕 4） | 有（11 檔） | 未全走鍵：版面字面 0、腳本中文字面行 596 | 未審 | — |
| R058 | 學識點商店 | `academy-knowledge-shop-screen`／`AcademyKnowledgeShop`／Popup | `screens/academy-knowledge-shop-screen.json` | 腳本引用 6 檔（首見 assets/scripts/core/systems/nurture/AcademyKnowledgeShop.ts） | 傳承組 | 無實拍 | 無實拍 | 橫 11 | 未確認 | 條9（按鈕 11） | 有（7 檔） | 未全走鍵：版面字面 0、腳本中文字面行 276 | 未審 | — |
| R059 | 傳承入口 | `academy-lineageentry-screen`／`AcademyLineageEntry`／Popup | `screens/academy-lineageentry-screen.json` | 腳本引用 3 檔（首見 assets/scripts/core/systems/nurture/AcademyLineageEntryView.ts） | 傳承組 | 無實拍 | 無實拍 | 橫 5 | 未確認 | 條9（按鈕 5） | 有（3 檔） | 未全走鍵：版面字面 0、腳本中文字面行 2 | 未審 | — |
| R060 | 期中目標進度條 | `academy-midterm-progress-bar-screen`／`AcademyMidtermProgressBar`／Popup | `screens/academy-midterm-progress-bar-screen.json` | 腳本引用 2 檔（首見 assets/scripts/ui/core/AcademyFlowView.ts） | 學府組 | 無實拍 | 無實拍 | 橫 0 | 未確認 | 未確認 | 有（1 檔） | 未全走鍵：版面字面 0、腳本中文字面行 244 | 未審 | — |
| R061 | 期中考 | `academy-midterm-screen`／`AcademyMidterm`／Popup | `screens/academy-midterm-screen.json` | 腳本引用 13 檔（首見 assets/scripts/core/systems/nurture/AcademyMidtermGoalView.ts） | 學府組 | 無實拍 | 無實拍 | 橫 4 / 直 4 | 未確認 | 條9（按鈕 4） | 有（10 檔） | 未全走鍵：版面字面 0、腳本中文字面行 635 | 未審 | — |
| R062 | 心情低落提示條 | `academy-mood-hint-bar-screen`／`AcademyMoodHintBar`／Popup | `screens/academy-mood-hint-bar-screen.json` | 腳本引用 2 檔（首見 assets/scripts/ui/core/AcademyFlowView.ts） | 學府組 | 無實拍 | 無實拍 | 橫 0 | 未確認 | 未確認 | 有（1 檔） | 未全走鍵：版面字面 0、腳本中文字面行 233 | 未審 | — |
| R063 | 外出／療養選單 | `academy-outing-menu-screen`／`AcademyOutingMenu`／Popup | `screens/academy-outing-menu-screen.json` | 腳本引用 8 檔（首見 assets/scripts/core/systems/nurture/AcademyOutingMenuViewModel.ts） | 學府組 | 無實拍 | 無實拍 | 橫 6 | 未確認 | 條9（按鈕 6） | 有（8 檔） | 未全走鍵：版面字面 0、腳本中文字面行 263 | 未審 | — |
| R064 | 學府進度回顧 | `academy-progress-review-screen`／`AcademyProgressReview`／Popup | `screens/academy-progress-review-screen.json` | 腳本引用 5 檔（首見 assets/scripts/core/systems/nurture/AcademyProgressReview.ts） | 學府組 | 無實拍 | 無實拍 | 橫 1 / 直 1 | 未確認 | 未確認 | 有（3 檔） | 未全走鍵：版面字面 0、腳本中文字面行 262 | 未審 | — |
| R065 | 學府成績單 | `academy-reportcard-screen`／`AcademyReportCard`／Popup | `screens/academy-reportcard-screen.json` | 腳本引用 5 檔（首見 assets/scripts/core/systems/nurture/AcademyCeremonyViewModel.ts） | 學府組 | 無實拍 | 無實拍 | 橫 2 | 未確認 | 未確認 | 有（3 檔） | 未全走鍵：版面字面 0、腳本中文字面行 10 | 未審 | — |
| R066 | 學府修業主畫面 | `academy-session-screen`／`AcademySession`／Popup | `screens/academy-session-screen.json` | 腳本引用 20 檔（首見 assets/scripts/core/systems/nurture/AcademyPointsViewModel.ts） | 學府組 | 無實拍 | 無實拍 | 橫 52 | 新版 AcademySessionPage | 條9（按鈕 52） | 有（20 檔） | 未全走鍵：版面字面 0、腳本中文字面行 564 | 未審 | — |
| R067 | 夏訓方針選擇 | `academy-summer-camp-select-screen`／`AcademySummerCampSelect`／Popup | `screens/academy-summer-camp-select-screen.json` | 腳本引用 4 檔（首見 assets/scripts/ui/core/AcademyFlowController.ts） | 學府組 | 無實拍 | 無實拍 | 橫 5 | 未確認 | 條9（按鈕 5） | 有（1 檔） | 未全走鍵：版面字面 0、腳本中文字面行 254 | 未審 | — |
| R068 | 夏訓事件彈窗 | `academy-summer-event-popup-screen`／`AcademySummerEventPopup`／Popup | `screens/academy-summer-event-popup-screen.json` | 腳本引用 3 檔（首見 assets/scripts/ui/core/AcademyFlowController.ts） | 學府組 | 無實拍 | 無實拍 | 橫 1 | 未確認 | 未確認 | 有（1 檔） | 未全走鍵：版面字面 0、腳本中文字面行 256 | 未審 | — |
| R069 | 支援卡組 | `academy-support-deck-screen`／`AcademySupportDeck`／Popup | `screens/academy-support-deck-screen.json` | 腳本引用 3 檔（首見 assets/scripts/ui/core/AcademySupportDeckController.ts） | 學府組 | 無實拍 | 無實拍 | 橫 33 | 新版 AcademySupportPage | 條9（按鈕 33） | 有（1 檔） | 未全走鍵：版面字面 0、腳本中文字面行 41 | 未審 | — |
| R070 | 入學前支援編組 | `academy-support-formation-screen`／`AcademySupportFormation`／Popup | `screens/academy-support-formation-screen.json` | 腳本引用 6 檔（首見 assets/scripts/ui/core/AcademyFlowController.ts） | 學府組 | 無實拍 | 無實拍 | 橫 22 / 直 22 | 新版 AcademyFormationPage | 條9（按鈕 22） | 有（3 檔） | 未全走鍵：版面字面 0、腳本中文字面行 266 | 未審 | — |
| R071 | 戰法替換 | `academy-tactic-replace-screen`／`AcademyTacticReplace`／Popup | `screens/academy-tactic-replace-screen.json` | 腳本引用 4 檔（首見 assets/scripts/ui/core/AcademyFlowController.ts） | 學府組 | 無實拍 | 無實拍 | 橫 9 | 未確認 | 條9（按鈕 9） | 有（1 檔） | 未全走鍵：版面字面 0、腳本中文字面行 251 | 未審 | — |
| R072 | 天賦覺醒 | `academy-talentawaken-screen`／`AcademyTalentAwaken`／Popup | `screens/academy-talentawaken-screen.json` | 腳本引用 10 檔（首見 assets/scripts/core/services/GameAcademySaveStore.ts） | 學府組 | 無實拍 | 無實拍 | 橫 1 | 未確認 | 未確認 | 有（8 檔） | 未全走鍵：版面字面 0、腳本中文字面行 127 | 未審 | — |
| R073 | 子嗣成長事件 | `child-growth-popup-screen`／`ChildGrowthPopup`／Popup | `screens/child-growth-popup-screen.json` | 腳本引用 6 檔（首見 assets/scripts/core/systems/YearEndDefense.ts） | 未確認 | 無實拍 | 無實拍 | 橫 3 | 未確認 | 未確認 | 有（2 檔） | 未全走鍵：版面字面 2、腳本中文字面行 235 | 未審 | — |
| R074 | 子嗣里程碑（抓周／及冠） | `lineage-milestone-screen`／`LineageMilestone`／Popup | `screens/lineage-milestone-screen.json` | 腳本引用 8 檔（首見 assets/scripts/core/managers/GameSession.ts） | 傳承組 | 無實拍 | 無實拍 | 橫 5 | 未確認 | 條9（按鈕 5） | 有（3 檔） | 未全走鍵：版面字面 0、腳本中文字面行 492 | 未審 | — |
| R075 | 借用好友教官 | `mentor-borrow-screen`／`NurtureMentorBorrow`／Popup | `screens/mentor-borrow-screen.json` | 腳本引用 2 檔（首見 assets/scripts/ui/core/MentorHoldingsController.ts） | 學府組 | 無實拍 | 無實拍 | 橫 9 | 未確認 | 條9（按鈕 9） | 無 | 未全走鍵：版面字面 11、腳本中文字面行 237 | 未審 | — |
| R076 | 教官卡詳情 | `mentor-card-detail-screen`／`MentorCardDetail`／Popup | `screens/mentor-card-detail-screen.json` | 腳本引用 4 檔（首見 assets/scripts/ui/core/FullscreenPageGate.ts） | 學府組 | 無實拍 | 無實拍 | 橫 4 | 教官卡圖鑑 AlbumPage | 條9（按鈕 4） | 有（3 檔） | 未全走鍵：版面字面 1、腳本中文字面行 369 | 未審 | — |
| R077 | 培育流程（開蒙禮） | `nurture-flow-screen`／`NurtureFlow`／Popup | `screens/nurture-flow-screen.json` | 大廳›培育›開獎・培育（依子功能名對應）；腳本引用 18 檔（首見 assets/scripts/ui/core/AcademyFlowView.ts） | 未確認 | 無實拍 | 無實拍 | 橫 38 | 未確認 | 條9（按鈕 38） | 有（14 檔） | 未全走鍵：版面字面 33、腳本中文字面行 667 | 未審 | — |
| R078 | 培育畢業紀錄 | `nurture-graduation-screen`／`NurtureGraduationRecord`／Popup | `screens/nurture-graduation-screen.json` | 腳本引用 1 檔（首見 assets/scripts/ui/scenes/LobbyScene.ts） | 未確認 | 無實拍 | 無實拍 | 橫 3 | 未確認 | 未確認 | 無 | 未全走鍵：版面字面 5、腳本中文字面行 234 | 未審 | — |
| R079 | 培育行程 | `nurture-session-screen`／`NurtureSession`／UI2D | `screens/nurture-session-screen.json` | 腳本引用 9 檔（首見 assets/scripts/core/managers/GameSession.ts） | 學府組 | 無實拍 | 無實拍 | 橫 0 | 未確認 | 未確認 | 有（16 檔） | 未全走鍵：版面字面 15、腳本中文字面行 303 | 未審 | — |
| R080 | 借用教官彈窗（聚合檔） | `borrow-mentor`／聚合檔條目 | `screens/support-card-screen.json` | 未確認 | 學府組 | 無實拍 | 無實拍 | 未確認 | 未確認 | 未確認 | 無 | 待查 | 未審 | — |

## 大廳與共用彈窗（23 列）

| 編號 | 名稱（中文） | 識別（id／uiId／層級） | 來源檔 | 怎麼進去 | 主責組 | 直拿圖 | 橫拿圖 | 按鈕數（橫／直） | 重複功能 | 標準不過項 | 測試（tests/） | 四語 | 審核狀態 | 審核版本 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| R081 | 武將詳情 ds3（舊版） | `character-ds3-main`／- | `screens/character-ds3-main.json` | 腳本引用 6 檔（首見 assets/scripts/ui/components/character-ds3/CharacterDs3OverviewChild.ts） | 未確認 | 無實拍 | 無實拍 | 橫 9 | 與 R162、R112-R114 同為武將詳情 | 條9（按鈕 9） | 有（1 檔） | 未全走鍵：版面字面 20、腳本中文字面行 255 | 未審 | — |
| R082 | 大廳幕府大廳 | `lobby-hall-screen`／- | `screens/lobby-hall-screen.json` | 腳本引用 7 檔（首見 assets/scripts/core/systems/HallLandscapeChrome.ts） | 大廳組 | N/local_6dd55677-4550-4196-81b7-35c99dbc1848/lobby-audit-1224/p412/00_lobby.png | N/local_6dd55677-4550-4196-81b7-35c99dbc1848/lobby-audit-1224/l892/00_大廳.png | 橫 0 / 直 0 | 與 R033、R084 同為大廳 | 未確認 | 有（13 檔） | 未全走鍵：版面字面 160、腳本中文字面行 239 | 未審 | — |
| R083 | 戰績排行榜 | `lobby-leaderboard-screen`／`LobbyLeaderboard`／Popup | `screens/lobby-leaderboard-screen.json` | 腳本引用 5 檔（首見 assets/scripts/core/config/UIConfig.ts） | 未確認 | 無實拍 | 無實拍 | 橫 5 / 直 5 | 未確認 | 條9（按鈕 5） | 無 | 未全走鍵：版面字面 17、腳本中文字面行 236 | 未審 | — |
| R084 | 大廳主畫面（舊版） | `lobby-main-screen`／- | `screens/lobby-main-screen.json` | 腳本引用 3 檔（首見 assets/scripts/ui/core/UILabelText.ts） | 未確認 | 無實拍 | 無實拍 | 橫 9 / 直 10 | 與 R082、R101 同為大廳 | 條9（按鈕 10） | 有（4 檔） | 未全走鍵：版面字面 87、腳本中文字面行 249 | 未審 | — |
| R085 | 任務詳情彈窗 | `lobby-mission-detail-dialog-screen`／`LobbyMissionDetailDialog`／Popup | `screens/lobby-mission-detail-dialog-screen.json` | 腳本引用 6 檔（首見 assets/scripts/core/config/UIConfig.ts） | 未確認 | 無實拍 | 無實拍 | 橫 7 / 直 7 | 任務新畫面 MissionDetailScreen | 條9（按鈕 7） | 有（3 檔） | 未全走鍵：版面字面 40、腳本中文字面行 262 | 未審 | — |
| R086 | 官職資訊列 | `lobby-officer-hud-screen`／`LobbyOfficerHud`／Popup | `screens/lobby-officer-hud-screen.json` | 腳本引用 2 檔（首見 assets/scripts/ui/core/OfficerPanelsController.ts） | 未確認 | 無實拍 | 無實拍 | 橫 1 / 直 1 | 未確認 | 未確認 | 有（1 檔） | 未全走鍵：版面字面 8、腳本中文字面行 234 | 未審 | — |
| R087 | 官職詳情 | `lobby-officer-page-screen`／`LobbyOfficerPage`／Popup | `screens/lobby-officer-page-screen.json` | 腳本引用 1 檔（首見 assets/scripts/ui/core/OfficerPanelsController.ts） | 未確認 | 無實拍 | 無實拍 | 橫 2 / 直 2 | 未確認 | 未確認 | 無 | 未全走鍵：版面字面 3、腳本中文字面行 0 | 未審 | — |
| R088 | 天下風雲榜 | `lobby-ranking-board-screen`／`LobbyRankingBoardPanel`／Popup | `screens/lobby-ranking-board-screen.json` | 腳本引用 1 檔（首見 assets/scripts/ui/scenes/lobby/LobbyRecordsPanels.ts） | 未確認 | 無實拍 | N/local_6dd55677-4550-4196-81b7-35c99dbc1848/lobby-audit-1224/l892/11_風雲榜.png | 橫 3 / 直 3 | 未確認 | 未確認 | 有（1 檔） | 未全走鍵：版面字面 8、腳本中文字面行 0 | 未審 | — |
| R089 | 新手引導 | `onboarding-tutorial-screen`／`OnboardingTutorial`／Popup | `screens/onboarding-tutorial-screen.json` | 腳本引用 10 檔（首見 assets/scripts/core/managers/GameSession.ts） | 未確認 | 無實拍 | 無實拍 | 橫 1 / 直 1 | 未確認 | 未確認 | 有（9 檔） | 未全走鍵：版面字面 4、腳本中文字面行 362 | 未審 | — |
| R090 | 官職進度 | `rank-progress-screen`／`RankProgress`／Popup | `screens/rank-progress-screen.json` | 腳本引用 14 檔（首見 assets/scripts/battle/controllers/BattleController.ts） | 未確認 | 無實拍 | 無實拍 | 橫 1 | 未確認 | 未確認 | 有（4 檔） | 未全走鍵：版面字面 2、腳本中文字面行 231 | 未審 | — |
| R091 | 官職晉升彈窗 | `rank-unlock-popup-screen`／`RankUnlockPopup`／Popup | `screens/rank-unlock-popup-screen.json` | 腳本引用 3 檔（首見 assets/scripts/core/systems/OfficerFeatureUnlocks.ts） | 未確認 | 無實拍 | 無實拍 | 橫 2 | 未確認 | 未確認 | 有（3 檔） | 未全走鍵：版面字面 3、腳本中文字面行 256 | 未審 | — |
| R092 | 戰鬥結算 | `result-popup-screen`／`ResultPopup`／Popup | `screens/result-popup-screen.json` | 腳本引用 20 檔（首見 assets/scripts/battle/views/BattleScene.ts） | 戰場組 | N/local_8bc3c992-b413-4577-892e-d200a7c5a80d/1225c實拍/直拿戰敗結算.png | N/local_8bc3c992-b413-4577-892e-d200a7c5a80d/夜間包實拍-1224t/25敗北結算橫.png | 橫 5 | 新版 BattleResultPage | 條9（按鈕 5） | 有（19 檔） | 未全走鍵：版面字面 0、腳本中文字面行 201 | 未審 | — |
| R093 | 戰勝結算 | `result-popup-victory-screen`／`ResultPopupVictory`／Popup | `screens/result-popup-victory-screen.json` | 腳本引用 1 檔（首見 assets/scripts/ui/components/VictoryResultComposite.ts） | 戰場組 | N/local_8bc3c992-b413-4577-892e-d200a7c5a80d/1225c實拍/直拿勝利結算.png | N/local_8bc3c992-b413-4577-892e-d200a7c5a80d/夜間包實拍-1224t/28勝利結算橫.png | 橫 4 / 直 4 | 新版 BattleResultPage | 條7：「戰利品」壓框；道具用字代圖 | 有（6 檔） | 走鍵（程式判定：無中文字面） | 退回 | 實拍1225 |
| R094 | 退役回顧 | `retire-review-screen`／`RetireReview`／Popup | `screens/retire-review-screen.json` | 腳本引用 10 檔（首見 assets/scripts/core/managers/GameSession.ts） | 未確認 | 無實拍 | 無實拍 | 橫 1 | 未確認 | 未確認 | 有（9 檔） | 未全走鍵：版面字面 0、腳本中文字面行 412 | 未審 | — |
| R095 | 突破演出（聚合檔） | `breakthrough-animation`／聚合檔條目 | `screens/support-card-screen.json` | 未確認 | 未確認 | 無實拍 | 無實拍 | 未確認 | 未確認 | 未確認 | 無 | 待查 | 未審 | — |
| R096 | 標題畫面 | `title-screen`／- | `screens/title-screen.json` | 腳本引用 2 檔（首見 assets/scripts/ui/core/TitleScreenBinder.ts） | 未確認 | 無實拍 | 無實拍 | 橫 0 | 未確認 | 未確認 | 有（3 檔） | 未全走鍵：版面字面 19、腳本中文字面行 1 | 未審 | — |
| R097 | 浮動提示訊息 | `toast-message-screen`／`ToastMessage`／System | `screens/toast-message-screen.json` | 腳本引用 7 檔（首見 assets/scripts/core/systems/ToastPlacement.ts） | 未確認 | 無實拍 | 無實拍 | 橫 0 | 未確認 | 未確認 | 有（4 檔） | 未全走鍵：版面字面 0、腳本中文字面行 278 | 未審 | — |
| R098 | 名將挑戰賽 | `tournament-screen`／`TournamentPanel`／Popup | `screens/tournament-screen.json` | 腳本引用 2 檔（首見 assets/scripts/ui/core/TournamentPanelController.ts） | 未確認 | 無實拍 | 無實拍 | 橫 5 | 未確認 | 條9（按鈕 5） | 有（4 檔） | 未全走鍵：版面字面 14、腳本中文字面行 283 | 未審 | — |
| R099 | 首年目標清單 | `year1-goals-screen`／`Year1Goals`／Popup | `screens/year1-goals-screen.json` | 腳本引用 13 檔（首見 assets/scripts/core/managers/GameSession.ts） | 未確認 | 無實拍 | 無實拍 | 橫 1 / 直 1 | 未確認 | 未確認 | 有（10 檔） | 未全走鍵：版面字面 4、腳本中文字面行 373 | 未審 | — |
| R100 | 少年投靠挑選 | `youth-pick-screen`／`YouthPick`／Popup | `screens/youth-pick-screen.json` | 腳本引用 2 檔（首見 assets/scripts/ui/core/FullscreenPageGate.ts） | 未確認 | 無實拍 | 無實拍 | 橫 5 / 直 5 | 未確認 | 條9（按鈕 5） | 有（1 檔） | 未全走鍵：版面字面 0、腳本中文字面行 234 | 未審 | — |
| R101 | 大廳主畫面（程式登記） | `(程式登記 UIID.LobbyMain)`／`LobbyMain`／UI | `core/config/UIConfig.ts` | 腳本引用 7 檔（首見 assets/scripts/core/config/UIConfig.ts） | 未確認 | 無實拍 | 無實拍 | 未確認 | 與 R084 同名 | 未確認 | 有（8 檔） | 未全走鍵：版面字面 0、腳本中文字面行 249 | 未審 | — |
| R102 | 系統警告（程式登記） | `(程式登記 UIID.SystemAlert)`／`SystemAlert`／System | `core/config/UIConfig.ts` | 腳本引用 1 檔（首見 assets/scripts/core/config/UIConfig.ts） | 未確認 | 無實拍 | 無實拍 | 未確認 | 未確認 | 未確認 | 有（1 檔） | 走鍵（程式判定：無中文字面） | 未審 | — |
| R103 | 浮動提示（程式登記） | `(程式登記 UIID.Toast)`／`Toast`／Notify | `core/config/UIConfig.ts` | 腳本引用 79 檔（首見 assets/scripts/battle/controllers/BattleController.ts） | 未確認 | 無實拍 | 無實拍 | 未確認 | 與 R097 同為浮動提示 | 未確認 | 有（59 檔） | 未全走鍵：版面字面 0、腳本中文字面行 1151 | 未審 | — |

## 武將與寶物（33 列）

| 編號 | 名稱（中文） | 識別（id／uiId／層級） | 來源檔 | 怎麼進去 | 主責組 | 直拿圖 | 橫拿圖 | 按鈕數（橫／直） | 重複功能 | 標準不過項 | 測試（tests/） | 四語 | 審核狀態 | 審核版本 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| R104 | 命鏡：飛升 | `bloodline-mirror-ascension-screen`／`BloodlineMirrorAscension`／Fullscreen | `screens/bloodline-mirror-ascension-screen.json` | 腳本引用 3 檔（首見 assets/scripts/core/config/UIConfig.ts） | 傳承組 | 無實拍 | 無實拍 | 橫 1 | 同版面：bloodline-mirror-awakening-screen、bloodline-mirror-loading-screen、bloodline-mirror-unowned-screen | 未確認 | 有（9 檔） | 未全走鍵：版面字面 1、腳本中文字面行 234 | 未審 | — |
| R105 | 命鏡：覺醒 | `bloodline-mirror-awakening-screen`／`BloodlineMirrorAwakening`／Fullscreen | `screens/bloodline-mirror-awakening-screen.json` | 腳本引用 3 檔（首見 assets/scripts/core/config/UIConfig.ts） | 傳承組 | 無實拍 | 無實拍 | 橫 1 | 同版面：bloodline-mirror-ascension-screen、bloodline-mirror-loading-screen、bloodline-mirror-unowned-screen | 未確認 | 有（6 檔） | 未全走鍵：版面字面 1、腳本中文字面行 234 | 未審 | — |
| R106 | 命鏡：載入 | `bloodline-mirror-loading-screen`／`BloodlineMirrorLoading`／Fullscreen | `screens/bloodline-mirror-loading-screen.json` | 腳本引用 6 檔（首見 assets/scripts/core/config/UIConfig.ts） | 傳承組 | 無實拍 | 無實拍 | 橫 1 / 直 1 | 新版 MingjingLoadingPage | 未確認 | 有（8 檔） | 未全走鍵：版面字面 2、腳本中文字面行 251 | 未審 | — |
| R107 | 命鏡：未持有 | `bloodline-mirror-unowned-screen`／`BloodlineMirrorUnowned`／Fullscreen | `screens/bloodline-mirror-unowned-screen.json` | 腳本引用 3 檔（首見 assets/scripts/core/config/UIConfig.ts） | 傳承組 | 無實拍 | 無實拍 | 橫 1 | 同版面：bloodline-mirror-ascension-screen、bloodline-mirror-awakening-screen、bloodline-mirror-loading-screen | 未確認 | 有（6 檔） | 未全走鍵：版面字面 1、腳本中文字面行 234 | 未審 | — |
| R108 | 精銳兵種圖鑑側欄 | `elite-troop-codex-rail-screen`／`EliteTroopCodexRail`／Popup | `screens/elite-troop-codex-rail-screen.json` | 未確認 | 未確認 | 無實拍 | 無實拍 | 橫 7 | 未確認 | 條9（按鈕 7） | 無 | 走鍵（程式判定：無中文字面） | 未審 | — |
| R109 | 虎符圖鑑 | `elite-troop-codex-screen`／`EliteTroopCodex`／Popup | `screens/elite-troop-codex-screen.json` | 腳本引用 9 檔（首見 assets/scripts/core/config/UIConfig.ts） | 未確認 | 無實拍 | 無實拍 | 橫 3 | 未確認 | 未確認 | 有（4 檔） | 未全走鍵：版面字面 30、腳本中文字面行 291 | 未審 | — |
| R110 | 因子繼承回饋 | `factor-inherit-feedback-screen`／`FactorInheritFeedback`／Popup | `screens/factor-inherit-feedback-screen.json` | 腳本引用 3 檔（首見 assets/scripts/core/systems/FactorInheritFeedback.ts） | 未確認 | 無實拍 | 無實拍 | 橫 1 | 未確認 | 未確認 | 有（1 檔） | 未全走鍵：版面字面 0、腳本中文字面行 252 | 未審 | — |
| R111 | 血統小傳 | `general-bloodline-vignette-screen`／`BloodlineVignette`／Popup | `screens/general-bloodline-vignette-screen.json` | 腳本引用 4 檔（首見 assets/scripts/ui/core/BloodlineVignetteText.ts） | 未確認 | 無實拍 | 無實拍 | 橫 1 | 未確認 | 未確認 | 有（1 檔） | 未全走鍵：版面字面 2、腳本中文字面行 250 | 未審 | — |
| R112 | 武將詳情血脈 v3 | `general-detail-bloodline-v3-screen`／`GeneralDetailBloodlineV3`／Popup | `screens/general-detail-bloodline-v3-screen.json` | 未確認 | 未確認 | 無實拍 | 無實拍 | 橫 0 | 與 R113、R114 同為武將詳情 | 未確認 | 有（1 檔） | 走鍵（程式判定：無中文字面） | 未審 | — |
| R113 | 武將詳情 | `general-detail-screen`／`GeneralDetail`／Popup | `screens/general-detail-screen.json` | 大廳›武將›名冊›點武將（依子功能名對應）；腳本引用 59 檔（首見 assets/scripts/core/config/UIConfig.ts） | 天下大地圖組 | N/local_6dd55677-4550-4196-81b7-35c99dbc1848/巡拍-play1225a/02_武將頁_直拿.png | N/local_6dd55677-4550-4196-81b7-35c99dbc1848/巡拍-play1225a/L02_武將頁_橫拿.png | 橫 12 | 新版 GeneralDetailScreen（程式建） | 條9：側欄 6 鈕＋底列 3 鈕 | 有（28 檔） | 未全走鍵：版面字面 12、腳本中文字面行 972 | 退回 | 實拍1225 |
| R114 | 武將詳情（整合版） | `general-detail-unified-screen`／`GeneralDetailUnified`／Popup | `screens/general-detail-unified-screen.json` | 腳本引用 3 檔（首見 assets/scripts/ui/components/GeneralDetailComposite.ts） | 天下大地圖組 | 無實拍 | 無實拍 | 橫 8 | 與 R113 同為武將詳情 | 條9（按鈕 8） | 有（5 檔） | 未全走鍵：版面字面 16、腳本中文字面行 19 | 未審 | — |
| R115 | 武將日誌 | `general-journal-screen`／`GeneralJournalPanel`／Popup | `screens/general-journal-screen.json` | 腳本引用 1 檔（首見 assets/scripts/ui/scenes/LobbyScene.ts） | 未確認 | 無實拍 | 無實拍 | 橫 3 | 未確認 | 未確認 | 有（1 檔） | 未全走鍵：版面字面 5、腳本中文字面行 234 | 未審 | — |
| R116 | 武將名冊 | `general-list-screen`／`GeneralList`／Game | `screens/general-list-screen.json` | 大廳›武將›武將名冊（依子功能名對應）；腳本引用 10 檔（首見 assets/scripts/core/config/UIConfig.ts） | 天下大地圖組 | N/local_6dd55677-4550-4196-81b7-35c99dbc1848/巡拍-play1225a/01_武將名冊_直拿.png | N/local_6dd55677-4550-4196-81b7-35c99dbc1848/巡拍-play1225a/L01_武將名冊_橫拿.png | 橫 1 / 直 1 | 未確認 | 未確認 | 有（8 檔） | 未全走鍵：版面字面 19、腳本中文字面行 346 | 未審 | — |
| R117 | 武將立繪面板 | `general-portrait-screen`／`GeneralPortrait`／Popup | `screens/general-portrait-screen.json` | 腳本引用 22 檔（首見 assets/scripts/battle/views/EnemyLastWordsStage.ts） | 天下大地圖組 | 無實拍 | 無實拍 | 橫 1 | 未確認 | 未確認 | 有（6 檔） | 未全走鍵：版面字面 0、腳本中文字面行 385 | 未審 | — |
| R118 | 武將速覽 | `general-quickview-screen`／`GeneralQuickViewPanel`／UI_2D | `screens/general-quickview-screen.json` | 腳本引用 2 檔（首見 assets/scripts/core/config/Constants.ts） | 天下大地圖組 | 無實拍 | 無實拍 | 橫 2 | 未確認 | 未確認 | 有（1 檔） | 未全走鍵：版面字面 1、腳本中文字面行 1 | 未審 | — |
| R119 | 武將版本圖鑑 | `general-version-gallery-screen`／`GeneralVersionGallery`／Popup | `screens/general-version-gallery-screen.json` | 腳本引用 7 檔（首見 assets/scripts/core/systems/GeneralVersionGallery.ts） | 未確認 | N/local_6dd55677-4550-4196-81b7-35c99dbc1848/巡拍-play1225a/08_更多_版本圖鑑彈窗_直拿.png | N/local_6dd55677-4550-4196-81b7-35c99dbc1848/巡拍-play1225a/L08_更多_版本圖鑑彈窗_橫拿.png | 橫 9 / 直 9 | 未確認 | 條9（按鈕 9） | 有（4 檔） | 未全走鍵：版面字面 18、腳本中文字面行 241 | 未審 | — |
| R120 | 榮譽牆 | `honor-wall-panel-screen`／`HonorWall`／Popup | `screens/honor-wall-panel-screen.json` | 大廳›武將›榮譽牆（依子功能名對應）；腳本引用 11 檔（首見 assets/scripts/core/managers/GameSession.ts） | 未確認 | 無實拍 | 無實拍 | 橫 1 / 直 1 | 未確認 | 未確認 | 有（10 檔） | 未全走鍵：版面字面 4、腳本中文字面行 338 | 未審 | — |
| R121 | 道具背包 | `item-bag-screen`／`ItemBag`／Popup | `screens/item-bag-screen.json` | 大廳›商城›背包（依子功能名對應）；腳本引用 11 檔（首見 assets/scripts/core/systems/ItemBagView.ts） | 未確認 | 無實拍 | 無實拍 | 橫 25 | 新版 BagPage | 條9（按鈕 25） | 有（8 檔） | 未全走鍵：版面字面 15、腳本中文字面行 300 | 未審 | — |
| R122 | 成人禮轉職 | `job-change-screen`／`JobChange`／Popup | `screens/job-change-screen.json` | 大廳›武將›成人禮（依子功能名對應）；腳本引用 12 檔（首見 assets/scripts/core/managers/GameSession.ts） | 未確認 | 無實拍 | 無實拍 | 橫 7 | 未確認 | 條9（按鈕 7） | 有（6 檔） | 未全走鍵：版面字面 10、腳本中文字面行 363 | 未審 | — |
| R123 | 日誌樞紐 | `journal-hub-screen`／`JournalHubPanel`／Popup | `screens/journal-hub-screen.json` | 腳本引用 1 檔（首見 assets/scripts/ui/scenes/LobbyScene.ts） | 未確認 | 無實拍 | 無實拍 | 橫 12 | 未確認 | 條9（按鈕 12） | 有（5 檔） | 未全走鍵：版面字面 9、腳本中文字面行 234 | 未審 | — |
| R124 | 傭兵結義 | `mercenary-panel-screen`／`MercenaryPanel`／Popup | `screens/mercenary-panel-screen.json` | 大廳›武將›傭兵結義（依子功能名對應）；腳本引用 7 檔（首見 assets/scripts/core/systems/MercenaryBond.ts） | 未確認 | 無實拍 | 無實拍 | 橫 11 | 未確認 | 條9（按鈕 11） | 有（6 檔） | 未全走鍵：版面字面 10、腳本中文字面行 238 | 未審 | — |
| R125 | 關係圖鑑 | `relation-graph-screen`／`RelationGraph`／Popup | `screens/relation-graph-screen.json` | 大廳›培育›關係圖鑑（依子功能名對應）；腳本引用 9 檔（首見 assets/scripts/core/systems/RelationGraph.ts） | 未確認 | 無實拍 | 無實拍 | 橫 17 | 未確認 | 條9（按鈕 17） | 有（4 檔） | 未全走鍵：版面字面 2、腳本中文字面行 262 | 未審 | — |
| R126 | 英靈卡詳情 | `spirit-card-detail-screen`／`SpiritCardDetail`／Popup | `screens/spirit-card-detail-screen.json` | 腳本引用 11 檔（首見 assets/scripts/ui/components/TallyDetailPortraitPage.ts） | 未確認 | 無實拍 | 無實拍 | 橫 2 | 未確認 | 未確認 | 有（3 檔） | 未全走鍵：版面字面 0、腳本中文字面行 272 | 未審 | — |
| R127 | 英靈圖鑑 | `spirit-codex-screen`／`SpiritCodex`／Popup | `screens/spirit-codex-screen.json` | 大廳›武將›英靈（依子功能名對應）；腳本引用 6 檔（首見 assets/scripts/ui/core/FullscreenPageGate.ts） | 未確認 | 無實拍 | 無實拍 | 橫 7 | 未確認 | 條9（按鈕 7） | 有（5 檔） | 未全走鍵：版面字面 6、腳本中文字面行 249 | 未審 | — |
| R128 | 英靈虎符詳情 | `spirit-tally-detail-screen`／`SpiritTallyDetail`／Popup | `screens/spirit-tally-detail-screen.json` | 腳本引用 9 檔（首見 assets/scripts/core/config/UIConfig.ts） | 未確認 | 無實拍 | 無實拍 | 橫 5 | 未確認 | 條9（按鈕 5） | 有（3 檔） | 未全走鍵：版面字面 3、腳本中文字面行 259 | 未審 | — |
| R129 | 教官・支援卡列表 | `support-card-list`／聚合檔條目 | `screens/support-card-screen.json` | 大廳›培育›支援卡（依子功能名對應）； | 學府組 | 無實拍 | 無實拍 | 橫 0 | 未確認 | 未確認 | 有（1 檔） | 走鍵（程式判定：無中文字面） | 未審 | — |
| R130 | 支援卡詳情 | `support-card-detail`／聚合檔條目 | `screens/support-card-screen.json` | 未確認 | 學府組 | 無實拍 | 無實拍 | 橫 0 | 未確認 | 未確認 | 有（1 檔） | 走鍵（程式判定：無中文字面） | 未審 | — |
| R131 | 培育教官編組 | `support-card-team-edit`／聚合檔條目 | `screens/support-card-screen.json` | 未確認 | 學府組 | 無實拍 | 無實拍 | 橫 0 | 未確認 | 未確認 | 有（1 檔） | 走鍵（程式判定：無中文字面） | 未審 | — |
| R132 | 奧義圖鑑 | `ultimate-codex-screen`／`UltimateCodex`／Popup | `screens/ultimate-codex-screen.json` | 腳本引用 7 檔（首見 assets/scripts/core/systems/UltimateUpgrade.ts） | 未確認 | 無實拍 | 無實拍 | 橫 1 | 未確認 | 未確認 | 有（4 檔） | 未全走鍵：版面字面 0、腳本中文字面行 243 | 未審 | — |
| R133 | 主城倉庫 | `warehouse-panel-screen`／`WarehousePanel`／Popup | `screens/warehouse-panel-screen.json` | 大廳›商城›倉庫（依子功能名對應）；腳本引用 2 檔（首見 assets/scripts/ui/core/WarehousePanelController.ts） | 未確認 | 無實拍 | 無實拍 | 橫 6 | 新版 WarehousePage | 條9（按鈕 6） | 有（5 檔） | 未全走鍵：版面字面 5、腳本中文字面行 15 | 未審 | — |
| R134 | 武將血統分頁（程式登記） | `(程式登記 UIID.GeneralDetailBloodline)`／`GeneralDetailBloodline`／PopUp | `core/config/UIConfig.ts` | 腳本引用 5 檔（首見 assets/scripts/core/config/UIConfig.ts） | 未確認 | 無實拍 | 無實拍 | 未確認 | 與 R113 血脈分頁 | 未確認 | 有（1 檔） | 未全走鍵：版面字面 0、腳本中文字面行 265 | 未審 | — |
| R135 | 武將速覽（程式登記） | `(程式登記 UIID.GeneralQuickView)`／`GeneralQuickView`／PopUp | `core/config/UIConfig.ts` | 腳本引用 10 檔（首見 assets/scripts/battle/views/BattleScene.ts） | 未確認 | 無實拍 | 無實拍 | 未確認 | 與 R118 同名 | 未確認 | 有（1 檔） | 未全走鍵：版面字面 0、腳本中文字面行 159 | 未審 | — |
| R136 | 英靈世家總覽（程式登記） | `(程式登記 UIID.SpiritFamilyOverview)`／`SpiritFamilyOverview`／PopUp | `core/config/UIConfig.ts` | 腳本引用 7 檔（首見 assets/scripts/core/config/UIConfig.ts） | 未確認 | 無實拍 | 無實拍 | 未確認 | 未確認 | 未確認 | 有（4 檔） | 未全走鍵：版面字面 0、腳本中文字面行 299 | 未審 | — |

## 抽卡商城（18 列）

| 編號 | 名稱（中文） | 識別（id／uiId／層級） | 來源檔 | 怎麼進去 | 主責組 | 直拿圖 | 橫拿圖 | 按鈕數（橫／直） | 重複功能 | 標準不過項 | 測試（tests/） | 四語 | 審核狀態 | 審核版本 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| R137 | 宿命轉蛋 | `destiny-opening-screen`／`DestinyOpening`／Popup | `screens/destiny-opening-screen.json` | 腳本引用 7 檔（首見 assets/scripts/core/systems/DestinyOpening.ts） | 未確認 | 無實拍 | 無實拍 | 橫 13 / 直 13 | 與 R140-R144 同為轉蛋 | 條9（按鈕 13） | 有（13 檔） | 未全走鍵：版面字面 8、腳本中文字面行 255 | 未審 | — |
| R138 | 天命商店 | `destiny-shop-screen`／`DestinyShop`／Popup | `screens/destiny-shop-screen.json` | 腳本引用 10 檔（首見 assets/scripts/core/services/LocalGachaService.ts） | 未確認 | 無實拍 | 無實拍 | 橫 4 / 直 4 | 與 R145 同版本族（天命商店） | 條9（按鈕 4） | 有（3 檔） | 未全走鍵：版面字面 13、腳本中文字面行 277 | 未審 | — |
| R139 | 重複名將分流彈窗 | `duplicate-pull-popup-screen`／`DuplicatePullPopup`／Popup | `screens/duplicate-pull-popup-screen.json` | 腳本引用 6 檔（首見 assets/scripts/ui/core/DuplicatePullPopupController.ts） | 未確認 | 無實拍 | 無實拍 | 橫 4 | 未確認 | 條9（按鈕 4） | 有（4 檔） | 未全走鍵：版面字面 21、腳本中文字面行 260 | 未審 | — |
| R140 | 轉蛋 ds3 | `gacha-ds3`／- | `screens/gacha-ds3.json` | 腳本引用 4 檔（首見 assets/scripts/ui/core/GachaActionBindings.ts） | 未確認 | 無實拍 | 無實拍 | 橫 0 | 與 R141、R143 同為轉蛋 | 未確認 | 有（6 檔） | 未全走鍵：版面字面 30、腳本中文字面行 239 | 未審 | — |
| R141 | 名將召喚主畫面 | `gacha-main-screen`／`GachaMain`／UI2D | `screens/gacha-main-screen.json` | 大廳›商城›轉蛋（依子功能名對應）；腳本引用 9 檔（首見 assets/scripts/core/config/UIConfig.ts） | 未確認 | 無實拍 | 無實拍 | 橫 10 | 與 R140、R143、R154 同為轉蛋 | 條9（按鈕 10） | 有（7 檔） | 未全走鍵：版面字面 51、腳本中文字面行 296 | 未審 | — |
| R142 | 抽卡結果 | `gacha-pull-result`／- | `screens/gacha-pull-result.json` | 腳本引用 2 檔（首見 assets/scripts/ui/core/GachaFlowCoordinator.ts） | 未確認 | 無實拍 | 無實拍 | 橫 0 / 直 0 | 與 R144、DrawResultPage 同為抽卡結果 | 未確認 | 有（2 檔） | 未全走鍵：版面字面 102、腳本中文字面行 19 | 未審 | — |
| R143 | 轉蛋主畫面（聚合檔） | `gacha-main`／聚合檔條目 | `screens/gacha-screen.json` | 腳本引用 7 檔（首見 assets/scripts/core/config/UIConfig.ts） | 未確認 | 無實拍 | 無實拍 | 橫 0 | 與 R141 同為轉蛋主畫面 | 未確認 | 有（7 檔） | 未全走鍵：版面字面 0、腳本中文字面行 266 | 未審 | — |
| R144 | 抽卡結果（聚合檔） | `gacha-result`／聚合檔條目 | `screens/gacha-screen.json` | 未確認 | 未確認 | 無實拍 | 無實拍 | 橫 0 | 與 R142 同為抽卡結果 | 未確認 | 有（7 檔） | 走鍵（程式判定：無中文字面） | 未審 | — |
| R145 | 天命商店（聚合檔） | `gacha-destiny-shop`／聚合檔條目 | `screens/gacha-screen.json` | 未確認 | 未確認 | 無實拍 | 無實拍 | 橫 0 | 與 R138 同為天命商店 | 未確認 | 有（1 檔） | 走鍵（程式判定：無中文字面） | 未審 | — |
| R146 | 占卜彈窗（聚合檔） | `divination-popup`／聚合檔條目 | `screens/gacha-screen.json` | 未確認 | 未確認 | 無實拍 | 無實拍 | 未確認 | 未確認 | 未確認 | 無 | 待查 | 未審 | — |
| R147 | 商店／轉蛋 ds3 | `gacha-shop-ds3`／- | `screens/gacha-shop-ds3.json` | 未確認 | 未確認 | 無實拍 | 無實拍 | 橫 0 | 與 R151、R152 同為商店 | 未確認 | 無 | 未全走鍵：版面字面 221、腳本中文字面行 0 | 未審 | — |
| R148 | 年度願望 | `hero-wish-pick-screen`／`HeroWishPickPanel`／Popup | `screens/hero-wish-pick-screen.json` | 未確認 | 未確認 | 無實拍 | 無實拍 | 橫 3 | 未確認 | 未確認 | 有（1 檔） | 未全走鍵：版面字面 2、腳本中文字面行 0 | 未審 | — |
| R149 | 招賢館 | `recruit-hall-screen`／`RecruitHall`／Popup | `screens/recruit-hall-screen.json` | 大廳›任務列›招賢館（依子功能名對應）；腳本引用 9 檔（首見 assets/scripts/ui/core/FullscreenPageGate.ts） | 未確認 | 無實拍 | 無實拍 | 橫 11 | 新版 RecruitPage | 條9（按鈕 11） | 有（3 檔） | 未全走鍵：版面字面 5、腳本中文字面行 247 | 未審 | — |
| R150 | 季度通行證 | `season-pass-screen`／`SeasonPass`／Popup | `screens/season-pass-screen.json` | 大廳›商城›通行證（依子功能名對應）；腳本引用 9 檔（首見 assets/scripts/core/managers/GameSession.ts） | 未確認 | 無實拍 | 無實拍 | 橫 6 | 未確認 | 條9（按鈕 6） | 有（2 檔） | 未全走鍵：版面字面 6、腳本中文字面行 361 | 未審 | — |
| R151 | 商城選購 | `shop-choose-screen`／`ShopChoose`／Popup | `screens/shop-choose-screen.json` | 腳本引用 3 檔（首見 assets/scripts/ui/core/PremiumPageSkin.ts） | 未確認 | N/local_6dd55677-4550-4196-81b7-35c99dbc1848/lobby-audit-1224/p412/07_推進一季彈窗.png | N/local_6dd55677-4550-4196-81b7-35c99dbc1848/lobby-audit-1224/l892/05_商城.png | 橫 14 / 直 14 | 與 R152、ShopHomePage 同為商城 | 條3/14：舊棕色、返回在左上、字代圖示 | 有（1 檔） | 未全走鍵：版面字面 0、腳本中文字面行 26 | 退回 | 實拍1224 |
| R152 | 商城主畫面 | `shop-main-screen`／`ShopMain`／Popup | `screens/shop-main-screen.json` | 大廳›商城›商店（依子功能名對應）；腳本引用 8 檔（首見 assets/scripts/core/config/UIConfig.ts） | 未確認 | 無實拍 | 無實拍 | 橫 11 | ShopHomePage 新版未見引用（兩版並存） | 未確認 | 有（5 檔） | 未全走鍵：版面字面 1、腳本中文字面行 289 | 未審 | — |
| R153 | 許願祭壇 | `wish-altar-screen`／`WishAltarPanel`／Popup | `screens/wish-altar-screen.json` | 腳本引用 1 檔（首見 assets/scripts/ui/scenes/lobby/LobbyWishOfferPanels.ts） | 未確認 | 無實拍 | 無實拍 | 橫 10 / 直 10 | 未確認 | 條9（按鈕 10） | 有（3 檔） | 未全走鍵：版面字面 30、腳本中文字面行 0 | 未審 | — |
| R154 | 轉蛋（程式登記） | `(程式登記 UIID.Gacha)`／`Gacha`／UI | `core/config/UIConfig.ts` | 腳本引用 119 檔（首見 assets/scripts/core/api/clientstorage/GachaLegacyStorage.ts） | 未確認 | 無實拍 | 無實拍 | 未確認 | 與 R141 同為轉蛋 | 未確認 | 有（116 檔） | 未全走鍵：版面字面 0、腳本中文字面行 874 | 未審 | — |

## 大地圖出巡（7 列）

| 編號 | 名稱（中文） | 識別（id／uiId／層級） | 來源檔 | 怎麼進去 | 主責組 | 直拿圖 | 橫拿圖 | 按鈕數（橫／直） | 重複功能 | 標準不過項 | 測試（tests/） | 四語 | 審核狀態 | 審核版本 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| R155 | 出戰卡組選擇 | `lobby-deck-select-screen`／`LobbyDeckSelect`／Popup | `screens/lobby-deck-select-screen.json` | 腳本引用 2 檔（首見 assets/scripts/ui/core/DeckSelectController.ts） | 未確認 | 無實拍 | 無實拍 | 橫 5 / 直 5 | 未確認 | 條9（按鈕 5） | 有（4 檔） | 未全走鍵：版面字面 7、腳本中文字面行 239 | 未審 | — |
| R156 | 出戰主將選擇 | `lobby-lead-select-screen`／`LobbyLeadSelect`／Popup | `screens/lobby-lead-select-screen.json` | 腳本引用 1 檔（首見 assets/scripts/ui/scenes/LobbyScene.ts） | 未確認 | 無實拍 | 無實拍 | 橫 5 / 直 5 | 未確認 | 條9（按鈕 5） | 有（4 檔） | 未全走鍵：版面字面 12、腳本中文字面行 234 | 未審 | — |
| R157 | 出征極速決戰 | `quick-sortie-screen`／`QuickSortie`／Popup | `screens/quick-sortie-screen.json` | 腳本引用 5 檔（首見 assets/scripts/ui/core/BattlePopupMaterialPlan.ts） | 未確認 | 無實拍 | 無實拍 | 橫 4 / 直 4 | 未確認 | 條9（按鈕 4） | 有（3 檔） | 未全走鍵：版面字面 0、腳本中文字面行 250 | 未審 | — |
| R158 | 外交・出征 | `rival-diplomacy-screen`／`RivalDiplomacy`／Popup | `screens/rival-diplomacy-screen.json` | 大廳›出征›外交・征伐（依子功能名對應）；腳本引用 8 檔（首見 assets/scripts/core/managers/GameSession.ts） | 未確認 | 無實拍 | 無實拍 | 橫 15 | 新版 DiplomacyPage | 條9（按鈕 15） | 有（5 檔） | 未全走鍵：版面字面 8、腳本中文字面行 356 | 未審 | — |
| R159 | 天下沙盤領地 | `sandtable-territory-screen`／`SandtableTerritory`／Popup | `screens/sandtable-territory-screen.json` | 大廳›任務列›天下沙盤（依子功能名對應）；腳本引用 8 檔（首見 assets/scripts/core/config/UIConfig.ts） | 天下大地圖組 | 無實拍 | 無實拍 | 橫 15 | 未確認 | 條9（按鈕 15） | 有（4 檔） | 未全走鍵：版面字面 28、腳本中文字面行 344 | 未審 | — |
| R160 | 戰前偵查 | `scout-panel-screen`／`ScoutPanel`／Popup | `screens/scout-panel-screen.json` | 腳本引用 6 檔（首見 assets/scripts/core/systems/ScoutIntel.ts） | 未確認 | 無實拍 | 無實拍 | 橫 5 / 直 5 | 未確認 | 條9（按鈕 5） | 有（7 檔） | 未全走鍵：版面字面 22、腳本中文字面行 276 | 未審 | — |
| R161 | 出征編制 | `sortie-setup-screen`／`SortieSetup`／Popup | `screens/sortie-setup-screen.json` | 大廳›出征›戰場（依子功能名對應）；腳本引用 7 檔（首見 assets/scripts/ui/components/ComboRosterPanel.ts） | 未確認 | N/local_8bc3c992-b413-4577-892e-d200a7c5a80d/編制頁單張/直1編制頁.png | N/local_8bc3c992-b413-4577-892e-d200a7c5a80d/編制頁單張/橫1編制頁.png | 橫 21 / 直 21 | 新版 DeployFormationPage（編制） | 條22：兵種卡裸插圖 | 有（17 檔） | 未全走鍵：版面字面 6、腳本中文字面行 247 | 退回 | 實拍1225 |

## 其他（5 列）

| 編號 | 名稱（中文） | 識別（id／uiId／層級） | 來源檔 | 怎麼進去 | 主責組 | 直拿圖 | 橫拿圖 | 按鈕數（橫／直） | 重複功能 | 標準不過項 | 測試（tests/） | 四語 | 審核狀態 | 審核版本 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| R162 | 武將詳情 ds3（元件版） | `character-ds3`／- | `screens/character-ds3.json` | 腳本引用 12 檔（首見 assets/scripts/ui/components/character-ds3/CharacterDs3OverviewChild.ts） | 未確認 | 無實拍 | 無實拍 | 橫 9 | 與 R081 同為武將詳情 ds3 | 條9（按鈕 9） | 有（18 檔） | 未全走鍵：版面字面 17、腳本中文字面行 369 | 未審 | — |
| R163 | 機率說明彈窗（聚合檔） | `rate-info-popup`／聚合檔條目 | `screens/gacha-screen.json` | 未確認 | 未確認 | 無實拍 | 無實拍 | 未確認 | 未確認 | 未確認 | 無 | 待查 | 未審 | — |
| R164 | 流程跳過編輯器 v2（聚合檔） | `v2-workflow-skip-editor`／- | `screens/v2-workflow-skip-editor.json` | 未確認 | 未確認 | 無實拍 | 無實拍 | 橫 0 | 未確認 | 未確認 | 無 | 走鍵（程式判定：無中文字面） | 未審 | — |
| R165 | 流程 v2（聚合檔） | `v2-workflow`／- | `screens/v2-workflow.json` | 未確認 | 未確認 | 無實拍 | 無實拍 | 橫 0 | 未確認 | 未確認 | 無 | 走鍵（程式判定：無中文字面） | 未審 | — |
| R166 | 支援卡（程式登記） | `(程式登記 UIID.SupportCard)`／`SupportCard`／PopUp | `core/config/UIConfig.ts` | 腳本引用 32 檔（首見 assets/scripts/core/api/localserver/SupportCardEffect.ts） | 學府組 | 無實拍 | 無實拍 | 未確認 | 與 R129-R131 同為支援卡 | 未確認 | 有（23 檔） | 未全走鍵：版面字面 0、腳本中文字面行 421 | 未審 | — |

## 純程式建的畫面（91 列）

來源檔相對 `assets/scripts/`。四語欄：掃畫面檔與同名 Text／Layout 檔的字面翻譯鍵與中文字串（動態拼接鍵掃不到）。演出類與共用元件一併列入。

| 編號 | 名稱（中文） | 識別（id／uiId／層級） | 來源檔 | 怎麼進去 | 主責組 | 直拿圖 | 橫拿圖 | 按鈕數（橫／直） | 重複功能 | 標準不過項 | 測試（tests/） | 四語 | 審核狀態 | 審核版本 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| R167 | 生活圈大街 | `LifeProtoScene` | `ui/life/cocos/LifeProtoScene.ts` | 大廳「出去逛逛」（首戰後）（引用：LifeDevOpen、LifeProtoEntry） | 生活圈組 | N/local_6dd55677-4550-4196-81b7-35c99dbc1848/實拍-1225e/t0-直拿下排.png | N/local_6dd55677-4550-4196-81b7-35c99dbc1848/實拍-1225e/t4-橫拿下排.png | 未確認 | 未確認 | 條18：需求面板、事件卡蓋住信封 | 有（37 檔） | 字面鍵 134（主檔四語缺 10）、中文字面行 98 | 退回 | 實拍1225 |
| R168 | 和武將說話（聊天頁） | `LifeTalkPage` | `ui/life/cocos/LifeTalkPage.ts` | 大街點人›聊天›走過去聊（LifeStreetEncounter）（引用：LifeStreetEncounter） | 生活圈組 | N/local_6dd55677-4550-4196-81b7-35c99dbc1848/實拍-1225f/直-3-聊天頁.png | N/local_6dd55677-4550-4196-81b7-35c99dbc1848/實拍-1225f/橫-3-聊天頁.png | 未確認 | 與大街圓鈕「聊天」同功能 | 條14/18：舊深棕、找人鈕蓋住選項 | 無 | 未確認 | 退回 | 實拍1225 |
| R169 | 送禮選禮小窗 | `GiftPickPanel` | `ui/components/character-ds3/GiftPickPanel.ts` | 大街點人›送禮；人生檔案；武將詳情›送禮（引用：GeneralDetailPortraitWire、LifeProfilePage） | 生活圈組 | N/local_6dd55677-4550-4196-81b7-35c99dbc1848/實拍-1225e/t2-送禮.png | 無實拍 | 未確認 | 三處入口共用 | 條4/14/19：列高過小、舊藍黑框、空狀態無前往鈕 | 無 | 未確認 | 退回 | 實拍1225 |
| R170 | 點人圓形選單 | `LifeRadialMenuHost` | `ui/life/cocos/LifeRadialMenuHost.ts` | 大街點人物（引用：LifeCityMapPanel、LifeProtoScene） | 生活圈組 | N/local_6dd55677-4550-4196-81b7-35c99dbc1848/實拍-1225e/t4-橫拿圓鈕.png | N/local_6dd55677-4550-4196-81b7-35c99dbc1848/實拍-1225e/t4-橫拿圓鈕.png | 未確認 | 未確認 | 未確認 | 無 | 字面鍵 14（主檔四語缺 5）、中文字面行 9 | 未審 | — |
| R171 | 學府期末加點視窗 | `AcademyFinalAllocOverlay` | `ui/core/AcademyFinalAllocOverlay.ts` | 學府結業後（LobbyScene）（引用：LobbyScene） | 學府組 | N/local_03120af9-ac62-46b8-9065-0c9ffbccd90e/學府驗收-v40/5b-加點分配確認.png | 無實拍 | 未確認 | 未確認 | 條4/14/17：舊棕色自建面板；派工回報提示蓋住魅力列 | 無 | 字面鍵 3（主檔四語缺 3）、中文字面行 0 | 退回 | 實拍1225 |
| R172 | 武將詳情（新版，程式建） | `GeneralDetailScreen` | `ui/general-detail/GeneralDetailScreen.ts` | 武將名冊›點武將（引用：GeneralDetailPortraitWire） | 天下大地圖組 | N/local_6dd55677-4550-4196-81b7-35c99dbc1848/巡拍-play1225a/02_武將頁_直拿.png | N/local_6dd55677-4550-4196-81b7-35c99dbc1848/巡拍-play1225a/L02_武將頁_橫拿.png | 未確認 | 與 R112-R114 同功能 | 同 R113 | 有（2 檔） | 未確認 | 未審 | — |
| R173 | 人生檔案 | `LifeProfilePage` | `ui/life/cocos/LifeProfilePage.ts` | 大街點人›檔案（引用：LifeProtoScene） | 生活圈組 | N/local_6dd55677-4550-4196-81b7-35c99dbc1848/實拍-1225e/t2-人生檔案.png | 無實拍 | 未確認 | 含送禮，與 GiftPickPanel 入口重疊 | 未確認 | 無 | 字面鍵 21（主檔四語缺 5）、中文字面行 0 | 未審 | — |
| R174 | 找人 | `LifeFindPage` | `ui/life/cocos/LifeFindPage.ts` | 大街「找人」鈕（引用：LifeProtoScene） | 生活圈組 | N/local_6dd55677-4550-4196-81b7-35c99dbc1848/實拍-1224u/01_find_page.png | 無實拍 | 未確認 | 未確認 | 未確認 | 有（2 檔） | 字面鍵 18（主檔四語缺 0）、中文字面行 15 | 未審 | — |
| R175 | 武將來信 | `LifeLettersPage` | `ui/life/cocos/LifeLettersPage.ts` | 大街信封（引用：LifeProtoScene） | 生活圈組 | N/local_6dd55677-4550-4196-81b7-35c99dbc1848/實拍-1224u/31_letters_open.png | 無實拍 | 未確認 | 與 MindRequestPanel 信箱相近（未確認） | 未確認 | 有（1 檔） | 字面鍵 16（主檔四語缺 0）、中文字面行 0 | 未審 | — |
| R176 | 城市地圖 | `LifeCityMapPanel` | `ui/life/cocos/LifeCityMapPanel.ts` | 大街「城市地圖」（引用：LifeProtoScene） | 生活圈組 | N/local_6dd55677-4550-4196-81b7-35c99dbc1848/實拍-1225d/P3-城市地圖.png | N/local_6dd55677-4550-4196-81b7-35c99dbc1848/實拍-1225d/L3-城市地圖.png | 未確認 | 未確認 | 未確認 | 有（5 檔） | 字面鍵 22（主檔四語缺 0）、中文字面行 26 | 未審 | — |
| R177 | 我的作品 | `LifeWorksPanel` | `ui/life/cocos/LifeWorksPanel.ts` | 大街「我的作品」（引用：LifeProtoScene） | 生活圈組 | 無實拍 | 無實拍 | 未確認 | 未確認 | 未確認 | 有（1 檔） | 字面鍵 18（主檔四語缺 1）、中文字面行 14 | 未審 | — |
| R178 | 店內人物狀態卡 | `LifeVenueCardHost` | `ui/life/cocos/LifeVenueCardHost.ts` | 大街›進店›點人（引用：LifeProtoScene） | 生活圈組 | N/local_6dd55677-4550-4196-81b7-35c99dbc1848/實拍-1225d/P5-店內.png | 無實拍 | 未確認 | 未確認 | 未確認 | 無 | 字面鍵 13（主檔四語缺 0）、中文字面行 13 | 未審 | — |
| R179 | 大街每日小事件（三選一） | `LifeStreetEventPanel` | `ui/life/cocos/LifeStreetEventPanel.ts` | 大街事件卡（引用：LifeProtoScene） | 生活圈組 | 無實拍 | 無實拍 | 未確認 | 未確認 | 未確認 | 有（3 檔） | 字面鍵 8（主檔四語缺 0）、中文字面行 0 | 未審 | — |
| R180 | 生活技能練習 | `LifeSkillPracticePanel` | `ui/life/cocos/LifeSkillPracticePanel.ts` | 大街›店內›練手藝（引用：LifeDevOpen、LifeProtoScene） | 生活圈組 | N/local_03120af9-ac62-46b8-9065-0c9ffbccd90e/今晚截圖-1222b/生活圈/直-2技能練習.png | N/local_03120af9-ac62-46b8-9065-0c9ffbccd90e/今晚截圖-1222b/生活圈/橫-2技能練習.png | 未確認 | 未確認 | 未確認 | 有（7 檔） | 字面鍵 23（主檔四語缺 0）、中文字面行 11 | 未審 | — |
| R181 | 店面小玩法 | `LifeShopGamePanel` | `ui/life/cocos/LifeShopGamePanel.ts` | 大街›店面（引用：LifeProtoScene） | 生活圈組 | N/local_03120af9-ac62-46b8-9065-0c9ffbccd90e/今晚截圖-1222b/生活圈/直-3小遊戲.png | N/local_03120af9-ac62-46b8-9065-0c9ffbccd90e/今晚截圖-1222b/生活圈/橫-3小遊戲.png | 未確認 | 未確認 | 未確認 | 有（2 檔） | 字面鍵 34（主檔四語缺 7）、中文字面行 2 | 未審 | — |
| R182 | 食物店烹飪小遊戲 | `LifeCookingShopPanel` | `ui/life/cocos/LifeCookingShopPanel.ts` | 大街›食物店（引用：LifeProtoScene） | 生活圈組 | 無實拍 | 無實拍 | 未確認 | 未確認 | 未確認 | 有（2 檔） | 字面鍵 7（主檔四語缺 1）、中文字面行 8 | 未審 | — |
| R183 | 雜貨鋪買賣 | `GroceryShopPanel` | `ui/life/cocos/GroceryShopPanel.ts` | 大街›雜貨鋪（引用：LifeProtoScene） | 生活圈組 | 無實拍 | 無實拍 | 未確認 | 與 LifeMarketSellPanel 同屬買賣 | 未確認 | 有（5 檔） | 字面鍵 17（主檔四語缺 17）、中文字面行 0 | 未審 | — |
| R184 | 雜貨鋪出售 | `LifeMarketSellPanel` | `ui/life/cocos/LifeMarketSellPanel.ts` | 大街›雜貨鋪›出售（引用：LifeProtoScene） | 生活圈組 | 無實拍 | 無實拍 | 未確認 | 同上 | 未確認 | 無 | 字面鍵 5（主檔四語缺 0）、中文字面行 0 | 未審 | — |
| R185 | 市集掛單看板 | `LifeListingBoardPanel` | `ui/life/cocos/LifeListingBoardPanel.ts` | 大街›市集（引用：LifePlayerListPanel、LifeProtoScene） | 生活圈組 | 無實拍 | 無實拍 | 未確認 | 未確認 | 未確認 | 有（1 檔） | 字面鍵 4（主檔四語缺 2）、中文字面行 11 | 未審 | — |
| R186 | 玩家掛單上架 | `LifePlayerListPanel` | `ui/life/cocos/LifePlayerListPanel.ts` | 市集看板›上架（引用：LifeListingBoardPanel） | 生活圈組 | 無實拍 | 無實拍 | 未確認 | 未確認 | 未確認 | 無 | 字面鍵 0（主檔四語缺 0）、中文字面行 13 | 未審 | — |
| R187 | 地點偶遇 | `LifeEncounterPanel` | `ui/life/cocos/LifeEncounterPanel.ts` | 大街事件（引用：LifeProtoScene） | 生活圈組 | 無實拍 | 無實拍 | 未確認 | 未確認 | 未確認 | 有（2 檔） | 字面鍵 6（主檔四語缺 0）、中文字面行 0 | 未審 | — |
| R188 | 馬匹事件 | `LifeHorseEventPanel` | `ui/life/cocos/LifeHorseEventPanel.ts` | 大街›馬廄（引用：LifeProtoScene） | 生活圈組 | 無實拍 | 無實拍 | 未確認 | 未確認 | 未確認 | 有（1 檔） | 字面鍵 8（主檔四語缺 0）、中文字面行 6 | 未審 | — |
| R189 | 馬廄 | `LifeStablePanel` | `ui/life/cocos/LifeStablePanel.ts` | 大街›馬廄（引用：LifeProtoScene） | 生活圈組 | 無實拍 | 無實拍 | 未確認 | 未確認 | 未確認 | 有（1 檔） | 字面鍵 4（主檔四語缺 0）、中文字面行 4 | 未審 | — |
| R190 | 結親生子（草稿待審） | `LifeBondsPanel` | `ui/life/cocos/LifeBondsPanel.ts` | 大街點人（開發入口為主）（引用：LifeBondsDevOpen、LifeStreetSocialHost） | 生活圈組 | 無實拍 | 無實拍 | 未確認 | 與 R021、BondingPairPage 同屬結緣 | 未確認 | 無 | 字面鍵 24（主檔四語缺 3）、中文字面行 21 | 未審 | — |
| R191 | 孩子出生 | `LifeChildBornPage` | `ui/life/cocos/LifeChildBornPage.ts` | 未見引用 | 生活圈組 | 無實拍 | 無實拍 | 未確認 | 未確認 | 未確認 | 無 | 字面鍵 7（主檔四語缺 0）、中文字面行 7 | 未審 | — |
| R192 | 提親／喜酒 | `LifeMarriagePage` | `ui/life/cocos/LifeMarriagePage.ts` | 大街婚事（引用：LifeProtoScene） | 生活圈組 | 無實拍 | 無實拍 | 未確認 | 與 R021、R035 同屬提親 | 未確認 | 無 | 未確認 | 未審 | — |
| R193 | 派人打工選人 | `LifeWorkSendPage` | `ui/life/cocos/LifeWorkSendPage.ts` | 大街›打工店（引用：LifeProtoScene） | 生活圈組 | 無實拍 | 無實拍 | 未確認 | 未確認 | 未確認 | 無 | 未確認 | 未審 | — |
| R194 | 怎麼玩說明卡 | `LifeHowToCard` | `ui/life/cocos/LifeHowToCard.ts` | 小遊戲「？」（引用：LifeCookingShopPanel、LifeProtoScene） | 生活圈組 | 無實拍 | 無實拍 | 未確認 | 未確認 | 未確認 | 有（1 檔） | 字面鍵 5（主檔四語缺 0）、中文字面行 4 | 未審 | — |
| R195 | 建築招牌 | `BuildingSignsPanel` | `ui/life/cocos/BuildingSignsPanel.ts` | 大街常駐（引用：LifeProtoScene） | 生活圈組 | 無實拍 | 無實拍 | 未確認 | 未確認 | 未確認 | 有（1 檔） | 字面鍵 1（主檔四語缺 0）、中文字面行 1 | 未審 | — |
| R196 | 茶藝打工小遊戲 | `TeaMiniGameView` | `ui/life/work/TeaMiniGameView.ts` | 打工›清風茶館（引用：WorkMiniGame） | 生活圈組 | 無實拍 | 無實拍 | 未確認 | 未確認 | 未確認 | 無 | 字面鍵 1（主檔四語缺 0）、中文字面行 0 | 未審 | — |
| R197 | 採藥打工小遊戲 | `HerbMiniGameView` | `ui/life/work/HerbMiniGameView.ts` | 打工›藥鋪（引用：WorkMiniGame） | 生活圈組 | 無實拍 | 無實拍 | 未確認 | 未確認 | 未確認 | 無 | 字面鍵 1（主檔四語缺 0）、中文字面行 0 | 未審 | — |
| R198 | 學府修業主畫面（新版） | `AcademySessionPage` | `ui/coreux/AcademySessionPage.ts` | 大廳›培育›學府（引用：LobbyScene） | 學府組 | 無實拍 | 無實拍 | 未確認 | R066 的新版（舊頁是否仍開啟未確認） | 未確認 | 有（10 檔） | 字面鍵 3（主檔四語缺 0）、中文字面行 2 | 未審 | — |
| R199 | 學府訓練演出 | `AcademyMobileLessonScene` | `ui/coreux/AcademyMobileLessonScene.ts` | 修業主畫面›訓練（引用：AcademySessionPage） | 學府組 | 無實拍 | 無實拍 | 未確認 | 未確認 | 未確認 | 無 | 字面鍵 10（主檔四語缺 0）、中文字面行 4 | 未審 | — |
| R200 | 入學（新版） | `AcademyEnrollPage` | `ui/coreux/AcademyEnrollPage.ts` | 大廳›培育›學府›入學（引用：LobbyScene） | 學府組 | N/local_03120af9-ac62-46b8-9065-0c9ffbccd90e/學府驗收-v40/1-入學成功與課程卡羈絆.png | 無實拍 | 未確認 | R053 的新版（舊頁是否仍開啟未確認） | 未確認 | 無 | 字面鍵 0（主檔四語缺 0）、中文字面行 8 | 未審 | — |
| R201 | 入學前支援編組（新版） | `AcademyFormationPage` | `ui/coreux/AcademyFormationPage.ts` | 入學流程（引用：LobbyScene） | 學府組 | 無實拍 | 無實拍 | 未確認 | R070 的新版（舊頁是否仍開啟未確認） | 未確認 | 無 | 未確認 | 未審 | — |
| R202 | 支援卡編組 | `AcademySupportPage` | `ui/coreux/AcademySupportPage.ts` | 未見引用 | 學府組 | 無實拍 | 無實拍 | 未確認 | 與 R069、R131 同功能 | 未確認 | 無 | 未確認 | 未審 | — |
| R203 | 校內事件（新版） | `AcademyEventPage` | `ui/coreux/AcademyEventPage.ts` | 修業中事件（引用：LobbyScene） | 學府組 | N/local_03120af9-ac62-46b8-9065-0c9ffbccd90e/學府驗收-v40/6-第3回合事件AB.png | 無實拍 | 未確認 | R054 的新版（舊頁是否仍開啟未確認） | 未確認 | 有（1 檔） | 未確認 | 未審 | — |
| R204 | 風華祭結果 | `AcademyFestivalPage` | `ui/coreux/AcademyFestivalPage.ts` | 修業中（引用：LobbyScene） | 學府組 | 無實拍 | 無實拍 | 未確認 | 未確認 | 未確認 | 有（2 檔） | 字面鍵 1（主檔四語缺 1）、中文字面行 33 | 未審 | — |
| R205 | 勁敵比試結果 | `AcademyRivalPage` | `ui/coreux/AcademyRivalPage.ts` | 期中／期末（引用：LobbyScene） | 學府組 | 無實拍 | 無實拍 | 未確認 | 未確認 | 未確認 | 有（1 檔） | 字面鍵 0（主檔四語缺 0）、中文字面行 13 | 未審 | — |
| R206 | 結業串接（典禮→成績單） | `AcademyGradSeqPage` | `ui/coreux/AcademyGradSeqPage.ts` | 結業時（引用：LobbyScene） | 學府組 | 無實拍 | 無實拍 | 未確認 | 與 R052、R065 同流程 | 未確認 | 有（1 檔） | 字面鍵 1（主檔四語缺 0）、中文字面行 10 | 未審 | — |
| R207 | 結業結算（新版） | `AcademyGradResultPage` | `ui/coreux/AcademyGradResultPage.ts` | 結業時（引用：LobbyScene） | 學府組 | N/local_03120af9-ac62-46b8-9065-0c9ffbccd90e/學府驗收-v40/5c-結業結算C級加點後.png | 無實拍 | 未確認 | R056 的新版（舊頁是否仍開啟未確認） | 未確認 | 有（2 檔） | 未確認 | 未審 | — |
| R208 | 出巡卡局 | `OutingPanel` | `ui/outing/OutingPanel.ts` | 大廳›出征›出巡（引用：OutingFlow） | 天下大地圖組 | 無實拍 | 無實拍 | 未確認 | 未確認 | 未確認 | 有（1 檔） | 未確認 | 未審 | — |
| R209 | 天下大地圖 | `WorldMapPanel` | `ui/world/WorldMapPanel.ts` | 大廳左側「勢力圖」／地圖入口（引用：SeasonShowEntry、WorldMapEntry） | 天下大地圖組 | N/local_6dd55677-4550-4196-81b7-35c99dbc1848/巡拍-play1225a/10_天下地圖_直拿_初始.png | 無實拍 | 未確認 | 未確認 | 未確認 | 有（5 檔） | 字面鍵 1（主檔四語缺 0）、中文字面行 34 | 未審 | — |
| R210 | 任務榜（新版） | `MissionBoardScreen` | `ui/mission/MissionBoardScreen.ts` | 大廳›任務（引用：MissionHallScreens） | 大廳組 | N/local_6dd55677-4550-4196-81b7-35c99dbc1848/lobby-audit-1224/p412/03_任務.png | N/local_6dd55677-4550-4196-81b7-35c99dbc1848/lobby-audit-1224/l892/03_內政.png | 未確認 | 與 R029 任務牆同類 | 條7/18：首年目標條蓋住資源與分類籤 | 有（2 檔） | 未確認 | 退回 | 實拍1225 |
| R211 | 任務詳情（新版） | `MissionDetailScreen` | `ui/mission/MissionDetailScreen.ts` | 任務榜›點任務（引用：LobbyMissionDetailDialogComposite） | 大廳組 | 無實拍 | 無實拍 | 未確認 | R085 的新版（舊頁是否仍開啟未確認） | 未確認 | 有（4 檔） | 未確認 | 未審 | — |
| R212 | 任務進行中 | `MissionRunningScreen` | `ui/mission/MissionRunningScreen.ts` | 任務榜（引用：MissionHallScreens） | 大廳組 | 無實拍 | 無實拍 | 未確認 | 未確認 | 未確認 | 有（1 檔） | 未確認 | 未審 | — |
| R213 | 任務結算 | `MissionResultScreen` | `ui/mission/MissionResultScreen.ts` | 任務榜（引用：MissionHallScreens） | 大廳組 | 無實拍 | 無實拍 | 未確認 | 未確認 | 未確認 | 有（2 檔） | 未確認 | 未審 | — |
| R214 | 日報與派人出去 | `DailyDispatchPage` | `ui/coreux/DailyDispatchPage.ts` | 大廳日報（引用：LobbyCoreUxWire） | 未確認 | 無實拍 | 無實拍 | 未確認 | R024 的新版（舊頁是否仍開啟未確認） | 未確認 | 有（2 檔） | 字面鍵 36（主檔四語缺 0）、中文字面行 38 | 未審 | — |
| R215 | 大廳更多整頁 | `MoreMenuPage` | `ui/coreux/MoreMenuPage.ts` | 大廳右上三線鈕（引用：LobbyCoreUxWire） | 大廳組 | 無實拍 | 無實拍 | 未確認 | 未確認 | 未確認 | 有（3 檔） | 字面鍵 37（主檔四語缺 0）、中文字面行 38 | 未審 | — |
| R216 | 設定 | `SettingsPage` | `ui/coreux/SettingsPage.ts` | 標題／更多›設定（引用：SettingsAboutModal） | 未確認 | 無實拍 | 無實拍 | 未確認 | 與 R007 戰鬥設定分開 | 未確認 | 有（2 檔） | 字面鍵 38（主檔四語缺 0）、中文字面行 48 | 未審 | — |
| R217 | 商城首頁（新版型） | `ShopHomePage` | `ui/coreux/ShopHomePage.ts` | 未見引用 | 未確認 | 無實拍 | 無實拍 | 未確認 | 與 R151、R152 同功能 | 未確認 | 有（1 檔） | 字面鍵 6（主檔四語缺 0）、中文字面行 6 | 未審 | — |
| R218 | 背包（新版） | `BagPage` | `ui/coreux/BagPage.ts` | 大廳›商城›背包（引用：LobbyStorageWire） | 未確認 | 無實拍 | 無實拍 | 未確認 | R121 的新版（舊頁是否仍開啟未確認） | 未確認 | 有（2 檔） | 字面鍵 55（主檔四語缺 1）、中文字面行 56 | 未審 | — |
| R219 | 倉庫（新版） | `WarehousePage` | `ui/coreux/WarehousePage.ts` | 大廳›商城›倉庫（引用：LobbyStorageWire） | 未確認 | 無實拍 | 無實拍 | 未確認 | R133 的新版（舊頁是否仍開啟未確認） | 未確認 | 有（2 檔） | 字面鍵 45（主檔四語缺 1）、中文字面行 46 | 未審 | — |
| R220 | 招賢館（新版） | `RecruitPage` | `ui/coreux/RecruitPage.ts` | 大廳›任務列›招賢館（引用：LobbyScene） | 未確認 | 無實拍 | 無實拍 | 未確認 | R149 的新版（舊頁是否仍開啟未確認） | 未確認 | 有（2 檔） | 字面鍵 36（主檔四語缺 1）、中文字面行 39 | 未審 | — |
| R221 | 外交（新版） | `DiplomacyPage` | `ui/coreux/DiplomacyPage.ts` | 大廳›出征›外交・征伐（引用：LobbyRivalWire） | 未確認 | 無實拍 | 無實拍 | 未確認 | R158 的新版（舊頁是否仍開啟未確認） | 未確認 | 有（3 檔） | 字面鍵 41（主檔四語缺 0）、中文字面行 1 | 未審 | — |
| R222 | 征伐（新版） | `CampaignPage` | `ui/coreux/CampaignPage.ts` | 大廳›出征›外交・征伐（引用：LobbyRivalWire） | 未確認 | 無實拍 | 無實拍 | 未確認 | 未確認 | 未確認 | 有（3 檔） | 字面鍵 38（主檔四語缺 0）、中文字面行 1 | 未審 | — |
| R223 | 太守府（新版） | `GovernorHallPage` | `ui/coreux/GovernorHallPage.ts` | 大廳›任務列›太守府（引用：LobbyRivalWire） | 未確認 | 無實拍 | 無實拍 | 未確認 | R028 的新版（舊頁是否仍開啟未確認） | 未確認 | 有（2 檔） | 字面鍵 46（主檔四語缺 0）、中文字面行 46 | 未審 | — |
| R224 | 諸侯榜 | `LordsBoardPage` | `ui/coreux/LordsBoardPage.ts` | 大廳（引用：LobbyCoreUxWire） | 未確認 | 無實拍 | 無實拍 | 未確認 | 與 R088 風雲榜相近（未確認） | 未確認 | 有（2 檔） | 字面鍵 24（主檔四語缺 0）、中文字面行 52 | 未審 | — |
| R225 | 教官卡圖鑑 | `AlbumPage` | `ui/coreux/AlbumPage.ts` | 大廳›培育（引用：LobbyScene） | 學府組 | 無實拍 | 無實拍 | 未確認 | 未確認 | 未確認 | 有（1 檔） | 字面鍵 1（主檔四語缺 0）、中文字面行 20 | 未審 | — |
| R226 | 放走俘虜頓悟確認 | `EpiphanyCardPage` | `ui/coreux/EpiphanyCardPage.ts` | 俘虜處置（引用：LobbyScene） | 未確認 | 無實拍 | 無實拍 | 未確認 | 未確認 | 未確認 | 有（1 檔） | 字面鍵 6（主檔四語缺 0）、中文字面行 6 | 未審 | — |
| R227 | 結緣配對（新版） | `BondingPairPage` | `ui/coreux/BondingPairPage.ts` | 未見引用 | 未確認 | 無實拍 | 無實拍 | 未確認 | 與 R022 同功能 | 未確認 | 有（1 檔） | 字面鍵 23（主檔四語缺 0）、中文字面行 23 | 未審 | — |
| R228 | 出征編制（新版型） | `DeployFormationPage` | `ui/coreux/DeployFormationPage.ts` | 未見引用 | 戰場組 | 無實拍 | 無實拍 | 未確認 | 與 R161 同功能 | 未確認 | 有（1 檔） | 字面鍵 18（主檔四語缺 0）、中文字面行 18 | 未審 | — |
| R229 | 戰果頁（新版型） | `BattleResultPage` | `ui/coreux/BattleResultPage.ts` | 戰鬥結束（ResultPopupComposite）（引用：ResultPopupComposite） | 戰場組 | 無實拍 | 無實拍 | 未確認 | 與 R092、R093 同功能 | 未確認 | 有（3 檔） | 字面鍵 55（主檔四語缺 0）、中文字面行 53 | 未審 | — |
| R230 | 抽將結果（新版型） | `DrawResultPage` | `ui/coreux/DrawResultPage.ts` | 轉蛋後（GachaFlowCoordinator）（引用：GachaFlowCoordinator） | 未確認 | 無實拍 | 無實拍 | 未確認 | 與 R142、R144 同功能 | 未確認 | 有（1 檔） | 字面鍵 9（主檔四語缺 0）、中文字面行 9 | 未審 | — |
| R231 | 典禮抽籤 | `CeremonyDrawPage` | `ui/coreux/CeremonyDrawPage.ts` | 未見引用 | 未確認 | 無實拍 | 無實拍 | 未確認 | 未確認 | 未確認 | 有（1 檔） | 字面鍵 8（主檔四語缺 0）、中文字面行 8 | 未審 | — |
| R232 | 三國季報兩頁 | `ChroniclePage` | `ui/coreux/ChroniclePage.ts` | 未見引用 | 天下大地圖組 | 無實拍 | 無實拍 | 未確認 | 與 R046 同功能 | 未確認 | 有（2 檔） | 字面鍵 43（主檔四語缺 0）、中文字面行 43 | 未審 | — |
| R233 | 命鏡載入（新版） | `MingjingLoadingPage` | `ui/coreux/MingjingLoadingPage.ts` | 未見引用 | 傳承組 | 無實拍 | 無實拍 | 未確認 | 與 R106 同功能 | 未確認 | 無 | 未確認 | 未審 | — |
| R234 | 選地區與出身 | `OriginPickPage` | `ui/coreux/OriginPickPage.ts` | 新開局（引用：OriginRegionOpening、LobbyScene） | 未確認 | 無實拍 | 無實拍 | 未確認 | 與 PlayerOriginPanel 同功能 | 未確認 | 有（2 檔） | 字面鍵 20（主檔四語缺 0）、中文字面行 20 | 未審 | — |
| R235 | 開局出身選擇（舊） | `PlayerOriginPanel` | `ui/core/PlayerOriginPanel.ts` | 新開局（引用：PlayerOriginOpening） | 未確認 | 無實拍 | 無實拍 | 未確認 | 與 OriginPickPage 同功能 | 未確認 | 無 | 字面鍵 8（主檔四語缺 8）、中文字面行 0 | 未審 | — |
| R236 | 年終典禮三頁（新版） | `YearEndPages` | `ui/coreux/YearEndPages.ts` | 年終（LobbySeasonPanels）（引用：LobbySeasonPanels） | 未確認 | 無實拍 | 無實拍 | 未確認 | R049、R050 的新版（舊頁是否仍開啟未確認） | 未確認 | 有（1 檔） | 字面鍵 42（主檔四語缺 0）、中文字面行 45 | 未審 | — |
| R237 | 年終觀禮 | `YearEndCeremonyPanel` | `ui/components/YearEndCeremonyPanel.ts` | 年終（引用：LobbyScene、LobbySeasonPanels） | 未確認 | 無實拍 | 無實拍 | 未確認 | 與 YearEndPages 同流程 | 未確認 | 有（2 檔） | 字面鍵 2（主檔四語缺 0）、中文字面行 1 | 未審 | — |
| R238 | 每季小報 | `SeasonNewsPopup` | `ui/components/SeasonNewsPopup.ts` | 推進一季（引用：LobbyScene） | 天下大地圖組 | N/local_03120af9-ac62-46b8-9065-0c9ffbccd90e/今晚截圖-1222b/大地圖/直1-三國小報.png | 無實拍 | 未確認 | 與季報、戰報同時段，疑重複 | 未確認 | 有（4 檔） | 字面鍵 5（主檔四語缺 0）、中文字面行 1 | 未審 | — |
| R239 | 共用領獎畫面 | `RewardScreen` | `ui/core/RewardScreen.ts` | 各獎勵點（引用：AcademyFestivalReward、LifeSkillPracticePanel） | 直屏組 | 無實拍 | 無實拍 | 未確認 | 未確認 | 未確認 | 有（3 檔） | 未確認 | 未審 | — |
| R240 | 共用確認視窗 | `ConfirmModal` | `ui/components/ConfirmModal.ts` | 各處（引用：InstructorGachaWidgets、LobbyScene） | 未確認 | 無實拍 | 無實拍 | 未確認 | 與 UxConfirm 兩套 | 未確認 | 有（1 檔） | 未確認 | 未審 | — |
| R241 | 新版頁確認視窗 | `UxConfirm` | `ui/coreux/UxConfirm.ts` | 新版頁內（引用：BagLayout、BondingPairLayout） | 未確認 | 無實拍 | 無實拍 | 未確認 | 與 ConfirmModal 兩套 | 未確認 | 無 | 未確認 | 未審 | — |
| R242 | 羈絆名單 | `ComboRosterPanel` | `ui/components/ComboRosterPanel.ts` | 大廳出征編制（引用：LobbyScene、LobbySortieSetup） | 戰場組 | 無實拍 | 無實拍 | 未確認 | 未確認 | 未確認 | 有（1 檔） | 未確認 | 未審 | — |
| R243 | 虎符詳情（直屏） | `TallyDetailPortraitPage` | `ui/components/TallyDetailPortraitPage.ts` | 虎符總覽›點卡（引用：TallyOverviewPortraitView、TigerTallyDetailComposite） | 戰場組 | 無實拍 | 無實拍 | 未確認 | 與 R014 同功能 | 未確認 | 有（1 檔） | 字面鍵 5（主檔四語缺 0）、中文字面行 5 | 未審 | — |
| R244 | 虎符總覽（直屏） | `TallyOverviewPortraitView` | `ui/components/TallyOverviewPortraitView.ts` | 編制頁›虎符總覽（引用：TigerTallyComposite、LobbySortieSetup） | 戰場組 | N/local_8bc3c992-b413-4577-892e-d200a7c5a80d/夜間包實拍-1224u/04虎符總覽直.png | 無實拍 | 未確認 | 與 R015 同功能 | 未確認 | 無 | 字面鍵 2（主檔四語缺 0）、中文字面行 2 | 未審 | — |
| R245 | 武將挑選抽屜 | `GeneralPickerSheet` | `ui/components/GeneralPickerSheet.ts` | 內政、任務詳情（引用：DomesticScreenBinder、MissionDetailScreen） | 未確認 | 無實拍 | 無實拍 | 未確認 | 未確認 | 未確認 | 有（1 檔） | 未確認 | 未審 | — |
| R246 | 戰法詳情子視窗 | `DetailSubWindow` | `ui/core/DetailSubWindow.ts` | 武將詳情、編制（引用：CharacterDs3TacticsChild、LobbySortieSetup） | 未確認 | 無實拍 | 無實拍 | 未確認 | 未確認 | 未確認 | 無 | 未確認 | 未審 | — |
| R247 | 君臣互動 | `LordInteractionPanel` | `ui/components/LordInteractionPanel.ts` | 大廳（引用：LordInteractionHost） | 大廳組 | 無實拍 | 無實拍 | 未確認 | 未確認 | 未確認 | 有（1 檔） | 未確認 | 未審 | — |
| R248 | 欠薪說明與送禮安撫 | `PayrollGiftPanel` | `ui/components/PayrollGiftPanel.ts` | 欠薪標記（引用：SalaryArrearsBadge） | 未確認 | 無實拍 | 無實拍 | 未確認 | 送禮另一套 | 未確認 | 無 | 字面鍵 11（主檔四語缺 0）、中文字面行 0 | 未審 | — |
| R249 | 盟約畫面 | `TreatyPanel` | `ui/components/TreatyPanel.ts` | 未見引用 | 未確認 | 無實拍 | 無實拍 | 未確認 | 未確認 | 未確認 | 無 | 未確認 | 未審 | — |
| R250 | 武將主動請求與信箱 | `MindRequestPanel` | `ui/components/mind/MindRequestPanel.ts` | 大廳、生活圈（引用：LifeProtoScene、LobbyScene） | 生活圈組 | 無實拍 | 無實拍 | 未確認 | 未確認 | 未確認 | 有（3 檔） | 未確認 | 未審 | — |
| R251 | 名冊欄位說明 | `FieldGlossaryPopup` | `ui/components/FieldGlossaryPopup.ts` | 武將名冊「？」（引用：GeneralListComposite） | 天下大地圖組 | 無實拍 | 無實拍 | 未確認 | 未確認 | 未確認 | 無 | 未確認 | 未審 | — |
| R252 | 小戰功目標清單 | `BattleFeatsPanel` | `battle/views/BattleFeatsPanel.ts` | 開戰（引用：BattleFeatsDirector） | 戰場組 | 無實拍 | 無實拍 | 未確認 | 未確認 | 未確認 | 無 | 未確認 | 未審 | — |
| R253 | 戰後敵將台詞 | `EnemyLastWordsStage` | `battle/views/EnemyLastWordsStage.ts` | 戰鬥結束（引用：BattleUIBridge） | 戰場組 | 無實拍 | 無實拍 | 未確認 | 未確認 | 未確認 | 有（3 檔） | 未確認 | 未審 | — |
| R254 | 首敗援兵演出 | `FirstDefeatReinforcementOverlay` | `battle/views/FirstDefeatReinforcementOverlay.ts` | 首次戰敗（引用：BattleUIBridge） | 戰場組 | 無實拍 | 無實拍 | 未確認 | 未確認 | 未確認 | 有（1 檔） | 未確認 | 未審 | — |
| R255 | 新手樂趣舞台 | `FunStageView` | `ui/fun/FunStageView.ts` | 大廳（引用：FunLobbyDirector） | 大廳組 | 無實拍 | 無實拍 | 未確認 | 未確認 | 未確認 | 無 | 未確認 | 未審 | — |
| R256 | 載入畫面 | `LoadingScene` | `ui/scenes/LoadingScene.ts` | 啟動（無 import 引用） | 直屏組 | 無實拍 | 無實拍 | 未確認 | 未確認 | 未確認 | 有（7 檔） | 字面鍵 0（主檔四語缺 0）、中文字面行 15 | 未審 | — |
| R257 | 標題登入場景 | `LoginScene` | `ui/scenes/LoginScene.ts` | 啟動（無 import 引用） | 未確認 | N/local_8bc3c992-b413-4577-892e-d200a7c5a80d/夜間包實拍-1224t/29結算返回首頁.png | 無實拍 | 未確認 | 與 R096 同畫面 | 未確認 | 有（5 檔） | 字面鍵 1（主檔四語缺 1）、中文字面行 1 | 未審 | — |

## 未確認欄統計（格數）

| 欄 | 未確認格數 |
|---|---|
| 名稱（中文） | 0 |
| 怎麼進去 | 15 |
| 主責組 | 124 |
| 按鈕數 | 106 |
| 重複功能 | 175 |
| 標準不過項 | 176 |
| 測試 | 0 |
| 四語 | 29 |
| 合計 | 625 |

有實拍的列：40／257。

## 審核紀錄

全部列預設「未審」，審核版本「—」。依 `ui-ux-standard.md` 第六節，通過須附直橫實拍並由側輔組蓋章；本骨架未附實拍。

## 戰力數字出現處

依程式與多語系字串掃描（2026-12-25），未逐頁實機確認。「大字」指以大字號顯示戰力數值。

| 檔名:行 | 畫面中文名 | 是否大字 | 說明 |
|---|---|---|---|
| assets/scripts/ui/general-detail/GeneralDetailScreen.ts:806-807 | 武將詳情 | 是（72 號字） | 單一武將戰力；算法 GeneralDetailModel.buildPower |
| assets/scripts/ui/general-detail/GeneralDetailScreen.ts:1374-1376 | 武將詳情（戰力說明彈窗） | 否 | 點戰力看說明一句 |
| assets/scripts/ui/core/TournamentPanelController.ts:119 | 錦標賽報名狀態 | 否 | 文字行「出戰：…（戰力 N）」，總戰力小字 |
| assets/scripts/ui/core/ScoutPanelController.ts:146 | 偵查面板 | 否 | 將領「評級」文字串接，非數值 |
| assets/scripts/battle/views/UnitRenderer.ts:3403 | 戰鬥單位列 | 未確認 | 註解寫「戰力」，程式實為 AttackBadge 區段，需實機確認 |
| assets/scripts/ui/core/SortieSetupController.ts:351-373 | 出征編制 | 否 | 顯示統率／智力等單項星數，未見總戰力數字 |
| assets/resources/i18n/zh-TW.json:11078 (`ui.general.ux.power`) | 武將詳情（戰力標籤） | 是 | 上列武將詳情的標籤字樣 |
| assets/resources/i18n/zh-TW.json:6732 (`sortie.best.reason.power`) | 出征編制（建議理由） | 否 | 「戰力不及」一句，無數字 |

查無結果（已查）：
- 搜尋畫面：未找到顯示總戰力的程式。
- 諸侯榜（ui/coreux/LordsBoardPage.ts）：國力分數有算（LordsBoardModel.ts:33），頁面未顯示數字。
- 版面 JSON（assets/resources/ui-spec/layouts）：無「戰力」「power」字樣的版面欄位。
- 資料層（GameSession.ts:7734、9980 `estimateSortiePower`）：只傳資料，UI 顯示未查到。

待確認：出征編制頁是否有總戰力大字，需實機或版面截圖確認；本次結論是未見。

## 武將名冊橫拿重做（學府組 2026-12-26 轉交，實拍 play-1226-b）

- 名冊開著時轉橫：版面沒換（仍是直版卡片擠中間、頂端被切），進詳情再返回才變橫版表格，且捲動歸零。
- 橫版表格：武力／智力／統率／政治／魅力五欄表頭只剩 ⓘ；字 6.6～10.5 CSS px。
- 橫拿進詳情出現深色舊版詳情頁，與藍色橫版詳情不一致。
- 返回鈕 36×17：學府組先放大到 44。
- 做法：比照收藏庫樣板整頁重做（直橫兩版、轉向即換版並保留捲動位置）。

- 大廳藍釉主鈕（推進一季、前往）上半淺藍、白字對比約 1.7～3（學府組 12/26 量），未達 4.5；1226-d 底圖加深或字加描邊，改共用樣式一處。

## 1226-f 定案版面（2026-12-26 使用者裁定）

製作規格：`spec-1226f-pick-and-gacha.md`。狀態皆為未做、未審。

- 開場少年三選一：一次看一位、左右滑；立繪先沿用成年版。
- 轉蛋十連開獎：逐張翻開、最高獎全螢幕演出、可隨時略過；機率與價格不動。
- 史小境：改為三國傳令小兵（外觀方向見規格第三節，圖未畫）。

## 下一批順序（2026-12-26 側輔組排定）

1. 重大共鳴彈窗（本表原未列；學府修業中跳出）——規格 `spec-1226f-resonance.md`。
2. 三國日報（R024）與季度戰報、三國小報：同一套閱讀頁樣板。
3. 武將詳情虎符裝卸（本表原未列；相關列 R014、R243、R128）。
4. 生活圈聊天頁（R168）、送禮小窗（R169）。
5. 任務榜（R210）、商城道具頁（R151）、學府期末加點（R171）。

備註：本表各列的審核狀態尚未回填 2026-12-26 的蓋章結果。
