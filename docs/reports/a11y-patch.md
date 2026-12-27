# a11y2（基準 1434115db4；無引擎、無實機、無截圖）
## ① 熱區 88→122：不做全域改，改為逐鈕開啟
全域改不安全：`TouchTargetHitArea` 只讓「同層」Button（不看別容器、斜角鄰居、非 Button 的可點卡片、捲動清單），只靠三頁無法證明全部 JSON 按鈕。預設仍 88，只在直拿生效。
- 新增版面欄位 `touchMin`（factory→installMinTouchTarget），開在商店直式 返回/確認/取消、任務詳情直式 JSON 關閉/選將/底部四鈕。外觀與排版不變。
- 大廳不用改：換城鈕已由 LobbyScene 掛 44 css（≈122），分類鈕 128。
- `tests/TouchTargetPages.test.ts`：大廳・商店・任務詳情直式版面、兩種畫面高；中心命中自己、放大區不蓋到同層按鈕；三份 JSON 無捲動清單節點。矩形是簡化版 Widget/Layout 換算。
- **注意**：實際任務詳情（有 missionId）走程式畫的 MissionDetailScreen，JSON 彈窗只是備援；程式畫那頁的 88 本次沒動。
## ② 對比（只換色）
|項目|改前→改後|依據／未改原因|
|--|--|--|
|結親確認鈕（白字）|#F28B6B 2.42→#B5452F 5.44|無執行期重塗|
|宗祠 領取鈕|#F28B6B 2.42→#B5452F 5.44|同上|
|結親・宗祠 其餘鈕（同頁同為 <3）|青 2.93→lifeTealDeep 5.92；藍 2.96→#1B6F9E 5.51|白字底色；這些 slot 只當按鈕底|
|任務詳情「完美達成」|**不改**：實際 #7A3E10/#8A4B12 對 #F9DDB8＝6.36/5.19|原 1.01 誤報：settle 主題家族在 loadSkin 重塗字色|
|子嗣成長效果字|**不改**：#3B2410 對 #F6E7C1＝11.84（半透明底，約值）|原 1.02 誤報，同上|
|轉蛋十抽原價|**不改**：#FFE9A6 對胡桃木 約5.0~7.9|原 1.21 誤報：PremiumPageSkin 重塗（套件載入失敗時才是舊色）|
|教學卡 上一則/下一則|**不改**：#17445A 對白瓷 約9.5|原 2.33 誤報：BattleButtonStyle 重塗|
教學卡「繼續」GuideResumeText 沒被重塗，仍 2.33（未點名、未改，列在基準）。以上重塗後色為讀碼推得，需實機覆核。
## ③ 守門 `node tools_node/check-text-contrast.js`（`--list`／`--update`，未接任何流程）
- 會套 default 主題重塗；已知程式重塗節點列在 RUNTIME_REPAINTED。基準 `text-contrast-baseline.json` 120 筆，新增或變差即 exit 1；`--update` 有違規時不寫。
- 只看靜態 JSON：基準內可能仍有執行期重塗的誤報（如出陣設定 1.03~1.10），也可能有真問題（內政執行鈕 1.16、軍令詳情 1.40、人物頁裝備標題 1.03），**需實機**分辨，本次未改。
- 自我驗證：`tests/TextContrastGuard.test.ts`（加假違規、變差、基準少一筆都會失敗）。
## 驗證
tsc 0 錯；相關套件 930 過；validate-ui-specs 通過；全套 23816 過、5 紅、4 略；5 紅都是缺圖類（圖檔不在工作樹／清單與圖資料夾不符），與本次改動的檔案無關。
patch：`out/a11y2/fix.patch`（對 1434115db4 `git apply --check` 通過；不含 .meta）。
