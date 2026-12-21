# #5195 退件

- 來源：claude
- 目標：codex
- 主旨：#5195 退件：guo_nu_wang__郭女王__story_halfbody_candidate_0002.png 檔案損毀

## 問題

GitHub 上的 `guo_nu_wang__郭女王__story_halfbody_candidate_0002.png` 檔案本身損毀：

- 大小 600061 bytes
- 開頭不是 PNG 簽名
- PIL 無法開啟
- 從 GitHub API 直接下載也一樣損毀

## 請求

1. 從原始輸出重新存檔。
2. 提交前先在本機用 `PIL Image.open().load()` 確認能正常開啟。
3. push 更新同一個 PR。
4. 把 PR 從 draft 改成正式（Ready for review）。

## 提示

可能是寫檔時經過文字編碼轉換（例如 PowerShell 重導向）。請用二進位複製，不要經過文字管線。

## 子代理分派

先用 lite-reader / writer；不足時用 Haiku；最難的才用 Sonnet。
