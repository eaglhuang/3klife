# r48 代表畫面 SVG 索引

來源目錄：/tmp/claude-0/s/016821230907/scratchpad/
輸出目錄：/tmp/claude-0/s/016821230907/scratchpad/screens-out/
處理：縮到最長邊 1280（超過才縮）、webp 品質 75、strip metadata、包成單張 image 的 SVG。

| 檔名 | 來源 | 說明 | 個資檢查 | 大小 (bytes) |
|---|---|---|---|---|
| r48-lobby-autumn-hint.svg | walk-v65-d/s9-tap-戰場-after.png（1280x720） | 許昌大廳，提示「秋天黃巾才會來」 | 無個資，未遮罩 | 105964 |
| r48-spring-end-encounter.svg | walk-v65-e/s02-advance-summer-popups.png（1280x720） | 「春末相遇」角色列表畫面（非疊加彈窗） | 無個資，未遮罩 | 116280 |
| r48-lobby-5s.svg | stuck-check/mon-t05s.png（2560x1440 縮為 1280x720） | 大廳 5 秒，「知道了」提示與底部導覽、出征、推進一季 | 無個資，未遮罩 | 64780 |
| r48-tutorial-zhidaole-before.svg | walk-v65-d/s2-tap-知道了-before.png（1280x720） | 教學彈窗「春夏先在街坊住下來」＋「知道了」 | 無個資，未遮罩 | 66432 |
| r48-tutorial-zhidaole-after.svg | walk-v65-d/s3-tap-出征-after.png（1280x720） | 同上教學彈窗（畫面顯示的是這個，不是每日補給） | 無個資，未遮罩 | 66432 |

## 個資檢查細節
- 五張都是遊戲畫面，沒有帳號名、登入資訊、信箱、真人名、裝置資訊。
- 左上角有效能除錯列（繪製 fps、記憶體數字），不屬個資，保留。
- 「許昌」「我軍」「趙雲」「蔡琰」「春末相遇」等為遊戲內角色名、城名、季節文字，依規定保留。
- 沒有遮罩或排除任何項目。

## 與派工單描述不符的地方（未修改檔案，只記錄）
1. r48-lobby-autumn-hint.svg：派工單說是「戰場春季不開放的提示」，畫面實際是大廳，提示文字為「秋天黃巾才會來」，看不到戰場鎖定提示。
2. r48-spring-end-encounter.svg：派工單說是「夏季推進時彈窗疊在一起」，畫面實際是單一「春末相遇」角色選擇畫面，沒有疊加彈窗。
3. r48-tutorial-zhidaole-after.svg：派工單說是「每日補給獎勵彈窗」，畫面實際是與 before 相同的教學彈窗（「知道了」）。兩檔內容不同，檔案 md5 不同。

## 未處理
- 派工單第 6 項「stuck-check/ 內標示施工中或我軍面板的截圖」：只用檔名搜尋，目錄內檔名為 chain-end.png、mon-t00s～t30s.png、probe-log.json、reload-after-10s.png，沒有「施工中」檔名，也沒有開圖確認內容。故略過。
