# 培育院據點頁接線規格（UI 製作組寫、UIUX 審）

底：`origin/cloud/stack-1228-a` 最新頭（併進您固定分支，不開新分支）。
核准稿：使用者 12/25 選「丙 據點整頁」，圖在 side-session-notes/local_6dd55677-4550-4196-81b7-35c99dbc1848/submenu-1225/hub-v2/overview.png（直版第一屏、下滑、速往、橫版）。照它做；只有「四、外觀三層」可以和稿不同。
元件：`ui/kit/UiSceneHub.ts` 的 `mountSceneHub`（接口見 ui-scene-hub-interface.md），目前只有開發展示頁在用。

## 一、入口
- 大廳底欄點「培育」直接開培育院整頁（蓋在大廳上），不再跳子選單五顆鈕。「返回」回大廳。
- 有入學令時直接開學府的捷徑（`LobbyScene._openCategoryShortcut`）保留。

## 二、段落（直版由上到下，橫版左到右；速往清單同順序）
1. 開獎・培育 → `_openNurtureFlow`
2. 學府 → `_openAcademyFlow`
3. 祠堂 → `_openClanShrine`
4. 關係圖鑑 → `_openRelationGraph`
5. 支援卡 → `onClickSupportCard`（未開放照現行條件畫鎖，寫一句開放條件）
6. 敬請期待（不可按）

下面的段有紅點時，第一屏下緣提示「下面 ○○ 有新事」。

## 三、狀態與紅點
只顯示現有資料算得出的（可開獎次數、修業中 x/4、可否祭祖、新緣分數）；沒有就不顯示。不新增玩法邏輯、不改存檔。

## 四、外觀三層（ui-ux-standard 第十節；本頁是示範）
- 資訊＝半透明：標題「培育院」、資源、段落狀態小條。
- 能按＝白瓷＋細金邊：段落掛牌、返回、速往、底欄、選單鈕。
- 對話＝半透明白泡配頭像或Q版。
- 元件現在的狀態小條或泡泡若是白瓷，直接改共用元件。

## 五、程式三層（第九節；本頁當全組範例）
- `assets/scripts/ui/core/NurtureHubModel.ts`：純函式，吃遊戲狀態、回 `HubView`，不 import cc。
- 版面固定值放 `UiHubLogic`（或 ui-spec），不 import cc。
- 只有元件與掛載端 import cc。
- 單元測試不開 Cocos 跑資料層：段落順序、鎖定、紅點、缺資料不顯示。

## 六、素材與文字
- 場景用 `assets/resources/life/scenes` 既有圖置中裁切（開獎用 wedding_hall_portrait、學府用 edu_academy，其餘挑最接近的），經 `resourceHubArt`；缺圖走元件淡色底，入口照按。
- 人物圖走共用讀取器。新句子走 `i18n-requests/`，四語由管理員填。

## 七、刪舊
拿掉培育子選單的分支與相關測試。子選單元件其他四類還在用，保留；四類都搬完才刪。

## 八、驗收
375×812、812×375 實拍：第一屏、下滑到底、速往打開、返回。內文 ≥16、按鈕字 ≥14、可按 ≥44、上 47 下 34。和丙稿左右並排交 UIUX。完成回一行 HEAD。
