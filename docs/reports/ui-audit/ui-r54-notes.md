# r54 ui 兩件說明（基底 cloud/v66-r54 78e744fe1）

## ② ui-morebtn-r54.patch（出去逛逛 蓋住 ☰）

- 原因：`assets/scripts/core/systems/HallLandscapeChrome.ts` 的 `hallStreetRightInset` 在 `scale >= text.maxScale`（0.6）時直接回 `sideInset`，不讓出 ☰ 寬度。1280x720（scale 0.667）、1366x768（0.711）、1920x1080（1.0）都走這支。844x390（0.361）原本有讓出，所以沒問題。
- 改法：拿掉 maxScale 早退，一律 `max(sideInset, 24 + ☰寬 + ceil(streetGapCss/scale))`。`hallMoreButtonSize` 在 scale≥maxScale 回 110，與 `LobbyMoreButton` 實際用的尺寸一致。
- 844x390 的數值與原本相同（同一公式）。
- 副作用：1920x1080、1366x768 的「出去逛逛」與連帶的季報信箱會往左移約 100 設計單位，為讓出 ☰ 所需。
- 新測試：`tests/HallMoreButtonClear1280.test.ts`，四個視窗。紅測試下 1280x720、1920x1080、1366x768 失敗，844x390 通過；修後全綠。
- 未改 LobbyMoreButton.ts、LobbyScene.ts（不需要）。
- 驗證：新測試＋相關 90 項全綠；IterableSpreadGuard、I18nMissingKeys、UiSelfDrawGuard 全綠；`git apply --cached --check` 對乾淨 HEAD 通過。

## ③ ui-honorwall-r54.patch（榮譽牆無提示）— 只有測試，沒有行為改動

- 查證：`LobbyRecordsPanels.openHonorWall` 在 `!host` 時已呼叫 `ctx.showNotOpenYet()`（`LobbyRecordsPanels.ts:161-163`，來自 commit 7f7ecb852「lobby entries that did nothing when tapped」）。LobbyScene 的 `openHonorWall`（`LobbyScene.ts:4152`）直接轉給 `_records`，更多選單的 `honorWall` 格（`LobbyScene.ts:8296`）也走這條。風雲榜（`_openRankingBoard`）同一個 `showNotOpenYet`，`_showNotOpenYet` 用 `LobbyMountNoticeController` 在掛載中回「大廳還在準備，請稍後再點一次。」（`ui.lobby.mount.loading`）。兩者說同一句。
- 因此在 78e744fe1 上靜態看不到「榮譽牆無聲」的路徑。無法在此環境實機重現；若實機仍無聲，最可能是 `LobbyRecordsPanels` 之外的例外或遮罩，需要在 1280x720 實機抓 log。
- `LOBBY_OPENER_MOUNT_IDS`（`lobby/LobbyConstants.ts`）沒有 `openHonorWall`／`_openRankingBoard`，所以點了不會補建，只會提示。若要「點了就補建」，要加一筆 `['openHonorWall', 'HonorWall']`，這是行為改變，未做。
- 新測試 `tests/HonorWallNotReadyNotice.test.ts` 在 HEAD 就是綠的（沒有可紅的缺陷），作為守門。`DeadButtons`、`HonorWallOpen`、`LobbyWire` 全綠。
- 需要改 LobbyScene 的情況：未發生。

## 其他

- `npx tsc -p tsconfig.test.json --noEmit`：3 個錯誤，全在 `assets/scripts/ui/components/UIScreenPreviewHost.ts`（163、727、729 行，TS2367），本次未碰該檔，屬基底既有問題，未修。
- 未做任務卡上鎖（派工單說明略過）。
- 未推送、未開子代理、未改禁區檔案、未自產 .meta。
- worktree：`/home/user/3klife-r54`（npm ci 已在工作樹內跑，無連結）。
