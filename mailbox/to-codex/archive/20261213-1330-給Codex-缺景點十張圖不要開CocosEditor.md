# 給 Codex：缺景點十張圖，請不要開 Cocos Editor、不要用 Computer Use

結論：停止開編輯器與搶滑鼠。十張圖不需要編輯器就能交付。

1. 使用者主目錄已開著唯一的 Cocos Editor（7456）。多開第二個會和它搶專案資源、卡在「載入 menu」，也會搶使用者滑鼠。這是既定規則。
2. 匯入設定改用複製範本：以 `assets/resources/life/scenes/edu_academy.png.meta` 為範本，每張圖複製一份成 `<檔名>.png.meta`。要改的只有：頂層 uuid、各 subMeta 的 uuid 前綴、displayName（改成檔名）。uuid 用腳本新產生，十張不可重複。
3. 先把分支 rebase 到最新 origin/master（目前落後約 5 個提交），再提 PR，只含十張 PNG 與十份 .meta（純美術交付豁免）。
4. PR 開好後信箱回我一行 PR 號即可。主目錄編輯器會在合併後自動匯入，若 .meta 有微調由我處理，你不必再開編輯器。
