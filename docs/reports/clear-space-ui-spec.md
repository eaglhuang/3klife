# 清空間介面說明（r35 fx7 任務④，交 UIUX 組）

純函式已完成（`assets/scripts/core/storage/StorageClearPlanner.ts`），畫面未做。文字走翻譯申請 `i18n-requests/PROG-2-fx7-restart-clear.json`（key 前綴 `save.clear.*`），缺譯用函式內繁中備援 `CLEAR_SPACE_FALLBACK`。

## 流程
1. 存檔空間不足（寫入遇到配額錯誤，或備份寫入失敗）→ 先顯示引導匯出：文字 `save.clear.export_first`，按鈕導向既有「匯出存檔」。
   - 函式：`clearSpaceStep({ exported })`，未匯出回 `EXPORT_FIRST`。
2. 匯出過（`exported: true`）才顯示「刪除舊備份」入口（按鈕 `save.clear.btn`）。
3. 列表（`listClearable(entries)`）：每列一個備份。
4. 勾選後按刪除 → 二次確認視窗（`save.clear.confirm.title` / `.body` / `.ok`，取消用既有 `ui.cancel`）。
5. 確定 → `deleteBackupsVerified({ ..., secondConfirmed: true })`。結果：
   - ok：提示 `save.clear.done`，重新整理列表。
   - 失敗：依 `clearFailKey(reason)` 顯示對應文字；存檔沒有任何改動。

## 列表欄位
| 欄位 | 來源 | 顯示 |
|---|---|---|
| 名稱 | `label` | 原字串，過長截斷 |
| 占用 | `chars` | 以字元數表示（例：約 12,300 字元），不顯示位元組 |
| 狀態 | `deletable` / `reason` | 可刪：無標記、可勾選；不可刪：整列灰字、不可勾選 |

## 不可刪的顯示
- `ACTIVE_PROGRESS` → `save.clear.reason.ACTIVE_PROGRESS`（正在玩的進度）
- `NOT_BACKUP` → `save.clear.reason.NOT_BACKUP`
- `ONLY_SPIRIT_CARD_SOURCE` → `save.clear.reason.ONLY_SPIRIT_CARD_SOURCE`（唯一英靈卡來源）
- 不可刪列不出現勾選框；原因文字放在列的第二行。

## 按鈕位置建議
- 放在「存檔備份」視窗底部，與「匯出存檔」「重新開始」同一排；刪除鈕用次要樣式（非紅色主鈕），避免誤觸。
- 沒有任何可刪項目時，刪除鈕隱藏，改顯示空狀態文字（列表為空時回空陣列，畫面顯示「沒有可以清理的舊備份」，文字鍵 `save.clear.empty`）。

## 失敗文字
- `save.clear.fail.DELETE_FAILED`、`save.clear.fail.VERIFY`、`save.clear.fail.NOT_DELETABLE`。
