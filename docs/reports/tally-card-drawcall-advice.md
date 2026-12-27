# 虎符卡降繪製建議（給本機；雲端沒有改這些檔）

公開版 v64、直屏 390×844、開場。整組 `TigerTallyPanel` 關掉：169→118（約 51 次，實測）。

| 做法 | 檔案 | 省 | 依據 |
|---|---|---|---|
| `TallyPhoneFace` 的名稱、兵、糧文字（12 個）建立時 `setCacheModeDeferred(label, Label.CacheMode.BITMAP)` | TallyPhoneFace.ts | 約 8 | 實測：只改這組，155→147 |
| 卡圖、框、菱形圖示放進同一張圖集（或同一張動態圖集可收的尺寸） | 圖集設定、TigerTallyComposite | 約 25～30 | 估算 |
| 繪製順序改成四張「所有底圖→所有框→所有圖示→所有字」，不要一張卡畫完換下一張 | TigerTallyComposite | 和上一列合起來才有效 | 估算 |
| 每卡的 Graphics 色塊併成一支或改同圖 Sprite | TallyCardStyle | 約 3～6 | 估算 |
| 被蓋住的舊文字標籤停用 | TigerTallyComposite | 4 | 實測 |
