# 少年三人組立繪：資源路徑與鍵名清單（1228-a）

## 規則
- 美術 id ＝ `<武將id>-young`；檔名照現有規則把 `-` 換成 `_`。走共用讀取器（`data/general-art-paths.json` 的現有樣板，**不用改**）。成年圖不動。
- 鍵名（讀取器傳的 id）：`zhao-yun-young`、`guan-yu-young`、`zhuge-liang-young`。名冊、存檔、轉蛋仍是原本的武將 id。
- 路徑都在 `assets/resources/` 底下，PNG、RGBA 透明底；Cocos 匯入型別 `sprite-frame`（同資料夾現有圖）。
- **放完圖一定要重跑** `node tools_node/build-general-art-manifest.js` 並一起提交，否則讀取器認定沒圖、照樣顯示暫代像。
- 圖還沒到時顯示暫代像，不會壞。

## 清單
來源都在 `origin/mailbox` 的 `mailbox/from-antigravity/`。

| 武將 | 種類 | 放到 | 尺寸 | 來源檔 |
|---|---|---|---|---|
| 趙雲 | 立繪 | `sprites/generals/zhao_yun_young_portrait.png` | 724×1536 | `attachments-teen-trio-v2/zhao_yun_young_v2_1536.png` |
| 趙雲 | 半身 | `sprites/generals/bust/zhao_yun_young_bust.png` | 720×960 | `attachments-teen-trio-crops/zhao_yun_young_bust_720x960.png` |
| 趙雲 | 頭像 | `sprites/generals/avatars/zhao_yun_young_avatar.png` | 256×256 | `attachments-teen-trio-crops/zhao_yun_young_avatar_256.png` |
| 關羽 | 立繪 | `sprites/generals/guan_yu_young_portrait.png` | 759×1536 | `attachments-teen-trio-v2/guan_yu_young_v2_1536.png` |
| 關羽 | 半身 | `sprites/generals/bust/guan_yu_young_bust.png` | 720×960 | `attachments-teen-trio-crops/guan_yu_young_bust_720x960.png` |
| 關羽 | 頭像 | `sprites/generals/avatars/guan_yu_young_avatar.png` | 256×256 | `attachments-teen-trio-crops/guan_yu_young_avatar_256.png` |
| 諸葛亮 | 立繪 | `sprites/generals/zhuge_liang_young_portrait.png` | 742×1536 | `attachments-teen-trio-v2/zhuge_liang_young_v2_1536.png` |
| 諸葛亮 | 半身 | `sprites/generals/bust/zhuge_liang_young_bust.png` | 720×960 | `attachments-teen-trio-crops/zhuge_liang_young_bust_720x960.png` |
| 諸葛亮 | 頭像 | `sprites/generals/avatars/zhuge_liang_young_avatar.png` | 256×256 | `attachments-teen-trio-crops/zhuge_liang_young_avatar_256.png` |

## 請留意
- 三選一畫面目前只用頭像（列左側的小頭像）；頭像沒有時退回立繪。半身先放著，之後要大圖時可用。
- 現有半身是 720×800，這三張是 720×960（比較高）；讀取器等比放進框，不會變形。
- Q 版三張還在畫，之後用同一規則：`sprites/generals/chibi/<檔名>_young_chibi.png`。
