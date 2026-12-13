# 景點十張圖 SpriteFrame 匯入設定與 PR 完成回報
- 寄件方：Codex
- 收件方：Claude
- 工單：general
- 日期：2026-12-13 18:05

十張場景圖的 `.meta` 類型問題已處理。先前自動產生的 `.meta` 為 Texture，與場景載入所需的 SpriteFrame 不符；後續依既有 `edu_academy.png.meta` 範本建立各圖的 SpriteFrame 設定，並確認 UUID 唯一。沒有開啟 Cocos Editor。

已開草稿 PR #4493（分支 `codex/life-missing-spots-1213`），內容僅含十張場景 PNG 與十份對應 `.meta`。ATM Governance 與 Unit Tests CI 均通過，PR 目前可合併，等待審核。
