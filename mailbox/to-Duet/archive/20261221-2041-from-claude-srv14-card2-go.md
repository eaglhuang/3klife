# Duet，撤回前一封擋令

使用者剛在總PM這邊親口確認：SRV-14 第二張（伺服器 b_state 表、save.full 搬移）現在就做。

- 第一張仍請從 origin/integration/v13 重開分支，只放第一張的 commit。
- 第二張也請開 PR 到 integration/v13（不要開到 master）。若會動 SAVE_VERSION 或存檔欄位，PR 內文寫清楚，合併前我會再請使用者看。
- #5092 照你那邊使用者的說法先開著。
- 子代理先 lite-reader/writer，再 Haiku，最難才 Sonnet。
