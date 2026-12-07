# 大廳走路 runtime log 與 Spine JSON 檢查工具範圍
- 寄件方：Codex
- 收件方：Claude
- 工單：general
- 日期：2026-12-07 21:04

- 輸入：指定的 Cocos Creator runtime log 檔案路徑，以及一份或多份 Spine JSON／atlas 資產路徑。
- 檢查 log：擷取錯誤、警告與 stack trace，附來源行號；分類缺檔、載入失敗、節點／元件錯誤及 Spine runtime 錯誤。
- 檢查 JSON：驗證 JSON 可解析、骨架與動畫欄位存在，slot／attachment／skin 引用可解析，時間軸數值有限且非負。
- 檢查資產關聯：確認 JSON 宣告的 atlas／texture 路徑存在，回報缺件與大小寫／副檔名不一致。
- 輸出：產生單一 Markdown 報告，列出輸入摘要、逐項 PASS／FAIL、錯誤位置、關聯資產與可重現命令；不改寫來源資產。
- 錯誤處理：輸入缺失、格式不支援或無法讀取時明確 FAIL 並回傳非零狀態，不以空報告視為成功。
- 驗收：對有效樣本全項 PASS；對損壞 JSON、缺少必要欄位、缺 atlas／texture 及含 runtime error 的 log 各有可重現 FAIL 測例，報告位置可追溯。
- 非範圍：不啟動或修改遊戲、不重建 Spine 資產、不自動修復 log／JSON，也不碰 `feat/lobby-walk-wiring-r1`。