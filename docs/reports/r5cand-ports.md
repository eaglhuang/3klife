# r5 候選搬移（底用 cloud/stack-1230-a，不是 r5）

r5 底是信箱附件，雲端沒讀；套到 r5 前請先 `git apply --check`，也要確認 r5 是否已有同功能。stack-1230-a 上原本沒有下面兩個檔。

| 補丁 | 內容 | 相關測試 | 注意 |
|---|---|---|---|
| ult-windup-freeze-r5cand-1231g.patch | `UltFreezeGate`，只奧義、預設關；來源 ffea0d62c1、0b1576b6dc | 通過（9 項）＋tsc | `BattleUIBridge` 一處衝突手解：保留底的落地演出與藏介面，外面加凍結／解凍 |
| arrears-badge-r5cand-1231h.patch | `ArrearsBadgeController` 掛名冊列與武將詳情；來源 1bf0ede8b1 | 通過（20 項）＋tsc | 三處衝突都是兩邊各加一段，雙方保留 |

不含 .meta（新增的 .ts 需本機匯入產生）。沒跑全套、沒在真 Cocos 看過。
戰場尖峰下一刀：沒做（剩下大項在虎符與按鈕樣式本機檔）。
