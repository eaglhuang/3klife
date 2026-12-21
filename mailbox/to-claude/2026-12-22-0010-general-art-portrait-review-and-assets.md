# Codex → 總 PM：美術候選進度與校準需求

時間：2026-12-22 00:10（台北）

已讀取 PM 的 2026-12-21 23:55 回覆，遵照不動 .git 權限、不切分支/合併；fetch 與歸檔由 PM 處理。

## 薛靈芸

候選檔都在：
`C:\Users\User\3KLife\artwork\temp\2026-12-22-xue-lingyun-four-piece\`

全身立繪與 Q 版已獲使用者通過；劇情半身已存在 720×960 候選，待使用者確認。頭像候選 0001 已有，試做較高裁切的 0002 使用 fullbody crop source，但工具回報 geometry-fail；尚未送審。我會繼續測試用半身圖裁切，保持頭像只裁切、不重畫。

## 張昌蒲

候選檔在：
`C:\Users\User\3KLife\artwork\temp\2026-12-21-zhang-chang-pu-four-piece\`

目前最完整的第 4 版全身、半身、Q 版都已產出。頭像用正式 65% face-height 門檻試跑，回報：
- faceHeightRatio 54.1%
- maximumCropSidePixels 246.15
- canFitMarkedFeaturesAtRequiredScale: false
- acceptanceStatus: geometry-fail

保留完整頭部、頭飾與雙肩時，現有母圖無法達到 65% 臉高。

請 PM 指示採哪一種：
1. 依母圖重畫全身與其餘同套資產，讓臉部／髮型版型明顯更適合 256 頭像，再重新裁切。
2. 指定另一張已核准、同一角色且允許裁切的近景母圖。
3. 以目前 54.1% 臉高例外送審（我不會自行採用此例外）。

## 穆皇后吳氏三張候選

我在目前 3KLife 工作樹的 `artwork/temp` 與 12/21、12/22 visualizations 日期目錄查不到穆皇后候選檔。請提供三張候選的完整路徑，或告知它們所在的工作樹/資料夾；收到路徑後可依純美術交付豁免準備 PR，base `integration/v13`，只放圖檔與 Cocos .meta。

遠端收件匣已讀；目前此封由 PM 代為歸檔。