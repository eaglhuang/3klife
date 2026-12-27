# 貼圖記憶體後續（底 1434115db4）

## ①大廳底圖：新底稿已大致解決
- 主大廳底圖只載當季、直拿用直式圖（de5126c27 之後），換季時換圖並歸還舊圖。
- v64 量到的秋景橫版（10.8MB）來自隱藏的 `BloodlineMirrorLoadingHost`／`SpiritFamilyOverviewHost`：bloodline-mirror-loading-default.json 的 bml.bg.full 寫死秋景，掛大廳時就整份預載。

## ②提早載的圖（讀程式＋瀏覽器追查）
| 圖 | 誰載的 | 處理 |
|---|---|---|
| 書院兩張場景 7MB | AcademyEventHost（彈窗旗標關著仍掛） | 本次已改：不掛 |
| general_detail_bg 8MB | CharacterDs3Host 背景表 | 本次已改：畫面第一次顯示才載 |
| 秋景橫版 10.8MB | 血脈鏡像兩個宿主 | 未改：要改成點開才掛（牽動控制器），或換掉版面裡寫死的圖 |
| recruit_bg 3.5MB | GachaHost 開場就掛 | 未改：_gachaHost 多處直接引用 |
| domestic_bg 3.5MB | DomesticHost（背景熱門清單） | 未改 |
| detail_content_bg 2MB | 圖鑑類宿主 | 未改 |
| bg_normal_night 5.4MB | LoadingScene 過場底圖（切場景時 decRef） | 未改：是否留在記憶體需另查 |

## ③離頁後為什麼不降
- 大廳畫面掛上後就留著（只是隱藏），沒有頁數上限；版面裡的圖在掛載時全部預載，元件一直持有，不歸還。
- LobbyScreenRetention 只管「大廳↔戰鬥」停放。
- 現行（預設）資源管理器沒有容量上限；MemoryManager 的 warningThreshold=200（個數）沒有接處理。
- 正式版已有上限（手機總量 155MB、閒置 40MB／48 項／60 秒；桌面 512／128），預設關（`?resourceV2=1` 才開）。它只能淘汰「已歸還」的圖，所以上面的宿主不放手，開了也降不多。這次想實測對照，路線被隨機事件打斷，**沒量成**。
- 建議：先讓隱藏畫面不預載、關頁歸還；正式版開關與上限改動另外由 PM 決定。

## ④文字畫布（進大廳前）
- 1642 張 16.9MB 裡，約 1600 張是接近 0 的空白畫布；MB 集中在少數大畫布（其中有些不像文字，沒逐張確認）。
- 共用字圖或延後建字的效益小，建議不做。
