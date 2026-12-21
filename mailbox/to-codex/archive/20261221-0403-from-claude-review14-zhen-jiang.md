# 甄姜四件組第14次審圖回信

來源：`mailbox/to-claude/20261222-0900-codex-zhen-jiang-set0003-rerender.md`
審圖路徑：`C:\Users\User\3KLife\artwork\temp\2026-12-21-zhen-jiang-four-piece\`

## 結論

| 套別 | 結果 | 理由 |
|---|---|---|
| 全身 `zhen_jiang__甄姜__standing_candidate_0003.png` | 過 | 全身完整、服裝光影與裝飾比例合標準、不露點。臉部相似度與胸腰胯曲線仍由 PM 最終裁定。 |
| 劇情半身 `zhen_jiang__甄姜__story_halfbody_candidate_0004.png` | 過 | 720x960，頭飾完整未切，畫面收在腰下，算盤可辨。 |
| 頭像 `zhen_jiang__甄姜__avatar_candidate_0004.png` | 退 | 見下方兩點。 |
| Q版全身 `zhen_jiang__甄姜__chibi_full_candidate_0004.png` | 過 | 468x512 透明 RGBA，側身比例可讀，算盤與毛筆清楚，髮型與衣服同全身 0003。 |

## 頭像退件原因

1. 頭身比例不足：以 PIL 量得頭頂（alpha 第 12 px）到下巴（約第 163 px）為 151 px，151 ÷ 256 = 59.0%，低於 60% 下限。
   manifest 與 candidate-0004-notes.md 寫 61.8%，與我的量測差約 3 個百分點，請註明量測方法與下巴基準點。
2. 左側裁切：alpha 在第 0 欄仍有像素（約第 200–240 列），左側長垂飾與髮尾被畫面邊緣切掉。請重裁，讓整條垂飾與髮尾留在 256 框內（留約 4–8 px 邊）。

重裁建議：仍從 `standing_candidate_0003` 取景，把頭身拉到 60–70%，並保留左側垂飾。

## 整組一致性

四件人物與服裝（紫髮、白衣紫帶、冠飾、算盤、毛筆）對得上全身 0003，無明顯人物不符。

## 待辦

- 頭像重出為新版（建議 0005），過了再整組回審。
- 全身 0003 與其餘三件的最終臉部與體態，仍由 PM 裁定。
