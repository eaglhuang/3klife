# 純黑底＋黃字＋紅方塊鈕 七頁盤點（issue 5484）

基準：origin/cloud/v66-r64 = dba523706（只讀 git show／git grep／git ls-tree）。
腳本：scan_skins.py（掃 skin 色）、entry_scan.py（找入口，git grep -F）。

## ① 來源（已抽核）

- 色票：ui-design-tokens.json:6 primary #B22222；:9 secondaryLight #FFE088；:58 backgroundDeep #0A0A0A。
- 沒有單一共用皮膚。每頁各有 skin JSON，色值以 token 寫死。
- 範例 spirit-codex-screen.skin.json：backdrop/card 底 backgroundDeep（a200／a246）；按鈕 primary（a160／確認 a220）；字 secondaryLight。
- 例外：honor-wall-panel-screen 用 nurture-flow-default（screens/honor-wall-panel-screen.json），與 nurture 系列共用。
- 通行證 screen 為 season-pass-screen，skin 為 season-pass-default（不是 season-pass-screen.skin）。

## ② 完整清單（scan_skins.py，判定條件見下）

判定：黑底＝slot 色 RGB 每通道 ≤ 0x2A 且 alpha ≥150；紅鈕＝slot 路徑含 button/btn/confirm/cta/action 且色相落在紅區。
- 底與鈕都符合：65 件（其中 24 件 entry_scan 未找到入口）。
- 只黑底：52 件（其中 37 件未找到入口）。
- 限制：鈕若命名為 pick／ok／accent 會漏抓；含 backgroundNavy 類偏藍黑。兩類皆為機器判定，未逐頁看圖。

七頁入口（已對 LobbyScene.ts／lobby/*.ts 核對）：
- job-change-screen：LobbyScene.ts:4367（JobChangeHost）
- mercenary-panel-screen：LobbyScene.ts:5286（MercenaryPanelHost）
- oath-hall-screen：LobbyScene.ts:5332（OathHallHost）；oath-hall-screen.skin.json 不在 tools_node 快照內
- relation-graph-screen：LobbyScene.ts:5984（RelationGraphHost）
- wish-altar-screen：lobby/LobbyWishOfferPanels.ts:73
- spirit-codex-screen：lobby/LobbyCodexPanels.ts:89
- season-pass-default：lobby/LobbySeasonPopups.ts:195-197（經 LobbyScene.ts:1443、2689）
- 榮譽牆 nurture-flow-default：lobby/LobbyRecordsPanels.ts:150-152（mountHonorWall，host HonorWallHost，screen honor-wall-panel-screen）

## ③ r64 已換？

掛載點：LobbyScene.ts _mountPreviewScreenHost（約 11096 行起）只做 setMaterialScope(hostNode, materialForScreenHost(hostName))，不改 skin 色。
- setMaterialScope 只寫 WeakMap；MaterialPlate.attach／refresh 讀取時才查祖先 scope（MaterialPlate.ts:83、138）。不影響既有 color-rect，也不自動換 skin 色。
- MaterialPlate._strip 只隱藏「被 attach 的節點本身與子節點」的底。
- MaterialPlateLogic.ts:133-139 TITAN_HOSTS 含 MercenaryPanelHost，故傭兵頁 scope 為 titan；其餘六頁為 porcelain。

逐頁：
- 七頁＋榮譽牆：這些頁的掛載程式碼內沒有 MaterialPlate.attach、dressPremiumPlate、dressPremiumFrame 呼叫。
- 唯一相關呼叫：LobbyRecordsPanels.ts:118 dressPortraitPopup。它只在版面有 id portraitPopupCard 時生效；該 id 只出現在 lobby-ranking-board 與 prison-cell 的直屏版面。榮譽牆無效果。
- 結論：七頁＋結義堂標「未換」（直接掛載層級）。頁內若用到 ConfirmModal、PlateRow、GeneralListComposite 等元件，是否蓋底＝未確認。

## ④ 建議改法

- 最省做法：在 _mountPreviewScreenHost 的 showScreen 之後，依 hostName 白名單統一 dress（底 → MaterialPlate porcelain kind 'panel'；紅鈕 → porcelain 'main'／'sub'；黃字 → 現成深色字 token。依總PM 底板一律藍白玉石的裁定，引用現成材質、不自訂色）。
- 白名單 8 件（七頁＋結義堂）：JobChangeHost、MercenaryPanelHost、OathHallHost、RelationGraphHost、WishAltarHost、SpiritCodexHost、SeasonPassHost、HonorWallHost。
- 字色是 skin JSON 的 label-style 寫死，.ts 內無 FFE088／B22222／0A0A0A 寫死（已搜 LobbyScene.ts 與五個 lobby 面板檔，無命中）。
- 共用風險：nurture-flow-default 被 screens 內 academy-enroll、general-version-gallery、honor-wall、mentor-card-detail、nurture-flow 共用。若改 skin 檔，會波及 5 個 screen；改在掛載點白名單則不會。
- 分批建議：第一批 6 件（job-change、mercenary、oath-hall、relation-graph、wish-altar、spirit-codex）；第二批 season-pass、榮譽牆。

## ⑤ 排除

- 戰場類：battle-hud-screen、battle-review-screen、battle-log、battle-settings、action-command、duel-challenge、strategist-hud-battle、turn-banner、scout-panel-screen、quick-sortie、sortie-setup-screen、prisoner-popup-screen。
- 危險紅鈕（依檔名與 danger 槽名判斷，語意未逐一確認）：retire-review-screen（retire.button.confirm）、prisoner-disposal-screen、prison-choose-screen、nurture.button.danger.bg（nurture-flow-default 與 academy-stage 共用，含榮譽牆）、academy.ux.button.danger.bg（academy-deck、academy-parchment）。

## ⑥ 守門／快照／測試

- tools_node/.ui-spec-snapshot.json：113 件 skin 有條目（結構 hash，註解說忽略文字值）。上述七頁中 oath-hall-screen 不在快照；其餘在內。改色值理論上不觸發，改鍵結構會觸發（未實跑）。
- 七頁相關測試（SpiritCodexLayout、RelationGraphController、MercenaryPanelController、SpiritCardDetailScreen、LayoutPortraitPaths、EconomySubsidyBanner、SeasonPass）：grep 無色碼斷言，色改低風險（未實跑）。
- tests/UiTextContrast.test.ts：對比門檻 4.5，只針對指定 skin 槽。改深字後需確認不踩到該檔列出的 slot（未確認是否掃全 skin）。
- 其他含 backgroundDeep／primary 的 tests 約 40+ 檔，未逐一確認。

## 未確認
- 直角（radius）是否符合：未查。
- 各頁實際截圖與 skin 對應：未做。
- 元件內部是否掛 MaterialPlate：未確認。
