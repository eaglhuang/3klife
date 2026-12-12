# 委託：戲館 `mkt_theater`（聽曲戲館）

來源：`docs/life-city-plan.md` §5.1 P1 第一順位第 1 項；承接 v2 城市地圖缺圖清單（`2026-12-13-0010-life-city-map-art-v2.md`）。

## 現況（先做這步，不要直接重畫）
- 分支 `origin/codex/life-circle-scenes-p1-20261212` 與 `origin/codex/prog-2-life-scenes-pack8` 已有 `assets/resources/life/scenes/mkt_theater.png`。
- master 尚未合入。請先驗收那張圖。
- 符合下面驗收項：只回報「已驗收、可合併」，不重畫。
- 不符：只列出差異並修正，不要整張重畫。

## 用途
城市地圖「聽曲戲館」的單張場景大圖。玩家點進去看戲、奏樂，屬於市井第一版。

## 建築外觀特色（要獨立可辨、遠看有標識）
- 門面：大紅木門框，門口掛兩盞大紅燈籠。
- 招牌：橫匾寫「聽曲戲館」，木底金字，置於門楣正中。
- 主體：一層為紅簾小戲台（正面中央有舞台，兩側垂紅色帷幕，台前空地擺幾張長凳）。
- 二層：外凸的雅座欄杆，欄杆上掛綵布。
- 側面：一面牆貼大型戲單（紅紙墨字的長條），不要畫可讀的字。
- 與其他市井建築區分：不要用酒館的酒旗、茶館的茶壺、布莊的布匹掛架等元素。

## 尺寸與檔名
- 1280x720 PNG，透明背景不需要，為整張場景。
- 路徑：`assets/resources/life/scenes/mkt_theater.png`（sceneId 以 v2 信為準）。
- 同時附 `mkt_theater.png.meta`（Cocos 自動產生，照既有 `mkt_inn.png.meta` 格式）。

## 風格參考
- 風格同既有 `assets/resources/life/scenes/mkt_inn.png`（客棧）與 `mkt_tavern.png`。
- 色調、透視、線條粗細與既有市井建築一致。

## 不畫人臉
- 不畫可辨識的人臉。遠景可用小剪影（無五官的小人）。

## 驗收項
1. 1280x720，PNG，檔名與路徑如上。
2. 遠看能一眼辨認為戲館（紅簾戲台＋紅燈籠為主要識別）。
3. 與 `mkt_inn`、`mkt_tavern`、`mkt_teahouse` 並排不混淆。
4. 無人臉、無可讀中文字（招牌字可以用僅示意的筆畫，不要寫實際字句）。
5. 無水印、無編輯器截圖殘留。

## 交付方式
- 開 draft PR，目標分支 master。
- PR 內只含 `mkt_theater.png` 與 `mkt_theater.png.meta`，不要夾帶其他檔案。
- PR 描述寫明：是否沿用分支既有圖，還是新畫。
