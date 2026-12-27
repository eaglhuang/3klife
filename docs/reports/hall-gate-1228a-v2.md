# 大廳滿版／資源列 出包前獨立驗收（854cf56838 對 08e92593eb）
結論：**不可出**。（實跑＝Chromium 最小頁或專案真函式；讀碼＝未在引擎執行，本機無法建置）

## 阻擋項
A. 推上的分支缺檔（實比 git tree）：以 index 把完整補丁套到 08e92593eb，與 HEAD 只差二進位檔。
 - HEAD 缺 8 張 build-templates/web-desktop/hall-bleed/*.jpg、26 個 assets/resources 圖（武將 lite／頭像、虎符框印 14、大街圖等，.meta 還在）、5 個 docs 檔。
 - HEAD 不是 08e92593eb 的後代（merge-base 3233acce）。原始碼內容與完整補丁一致。
 - 實跑缺 jpg 的直拿 390×844：上下是深色邊＋破圖小圖示與灰框（responsive-frame.js 的 img.src）。
B. ④ 彈窗漏收上下背景條（下述），每次換季就會遇到。

## ① 六尺寸×安全區：直拿 過；橫拿見②
repo 沒有大廳專用六尺寸（BattlePhoneLayout.test 的是戰場），採 360×640、390×844、430×932、844×390、932×430、1280×720。
- 實跑（真 responsive-frame.js＋style.css，iPhone UA）直拿 9 組：引擎尺寸＝#GameDiv；窄圖上下都蓋過螢幕邊緣，接縫目視正常（春）。
- 算（版面 json＋真背景函式）直拿：名牌 20–650、日期 660–940、☰ 950–1060、資源列 20–1060、底欄 1030/1048、逛逛 20–450 與推進一季 590–1060 同列，不重疊。
- 日期「第 1 年 春 · 晝」以專案粗體量約 292 > 280，靠 SHRINK 略縮，不出框（讀碼）。
- 次要：?lifeProto 開發鈕（左24、底166）會與移到左下的「出去逛逛」重疊；正式玩家看不到（LifeProtoEntry.ts:84-85）。

## ② 橫拿：按鈕 過；頂列 不過（既有，非本次改壞）
- 實跑專案 layout()（擴到安全區 0/47/59，844、932）：按鈕出界 0、重疊 0。橫拿無背景條（實跑）。
- 頂列寬需求 640+360+1020=2020，可用：844/47 1833（缺187）、844/59 1767（缺253）、932/47 1884（缺136）、932/59 1823（缺197）；安全區0 夠。
  日期牌必與名牌或資源列相疊（HallLandscapeChrome.ts:223-235 寬度；算術，未在引擎看畫面）。該檔本次沒改。
- 1280×720：需求 1540，夠（算）。

## ③ 換季／回大廳重畫：過（部分實跑）
- 實跑外框：春→夏→冬只留一組、換圖正確、夜色 0.6；轉橫拿移除、轉回重畫。
- 讀碼：戰鬥回來＝LobbyScene 重建；大街 StreetLayer、學府 *Page 開著時收起，關掉後下一輪重送。最多延遲 0.4 秒（LobbyScene.ts:7222-7223）。
- 沒驗：夜間接縫目視、畫布背景非同步載入與窄圖的時間差。

## ④ 彈窗收起：不過
判斷式在 LobbyScene.ts:7379，只看 LobbyScene／Canvas 直接子節點名。實跑 coversHallBleed＋isLobbyPanelNode，下列皆 false：
1. SeasonNewsPopup（SeasonNewsPopup.ts:90；內層 UiPopup: 是孫節點，看不到）。重現：直拿推進一季→季末小報開著。
2. DomesticOutcomeView（DomesticOutcomeView.ts:175，Canvas 子節點，全屏遮罩）。重現：有內政產出時換季。
3. 諸侯來訪面板（LordInteractionPanel.ts:18-26，掛在被列為底層的 LordInteractionHost 下，遮罩 alpha150）。重現：換季出現來訪事件。
 結果：畫布變暗、上下安全區仍是亮的大廳圖（讀碼推得，未在遊戲看）。修法：前兩個名字加進 coversHallBleed；第3個要另查子節點啟用狀態。
已涵蓋入口（讀碼）：FullscreenPageGate 名單各宿主（內政、招募、出征、學府、更多、任務板等）、*Page、MindMailboxPanel、UiPopup:（含確認窗、開場信）、StreetLayer、RewardScreen、MissionResultScreen。
沒驗：PayrollGiftPanel、ToastMessage 的 BlockingOverlay。

## ⑤ 離開大廳殘留：過
- onDestroy 送 null 並 setLobbyFrame(false)；實跑 #hall-bleed 移除、img 一併清掉、上緣由 65 回 97。
- 沒新增事件監聽；既有排程在 onDestroy 取消（讀碼）。

## ⑥ 六位／七位以上：過（不爆框），可讀性偏小
- 無「萬」縮寫；值框 SHRINK（LobbyMaterialSkin.ts padChip；直拿寬132）。引擎 SHRINK 未實跑。
- 粗體字量：999,999 → 約34號（360 寬 11.4css）；9,999,999 → 9.2css；99,999,999 → 8.2css；999,999,999 → 7.4css。

## ⑦ 大廳以外畫面：不過（需拍板）
- setLobbyFrame(true) 整個 LobbyScene 期間有效（LobbyScene.ts:1143 開、onDestroy 才關）。直拿 iPhone 無網址列時，更多、武將、商城、大街等「大廳場景內的所有整頁」上緣都由 inset+50 變 inset+18（實跑：97→65）。
- 這 32px 落在作者自己估的狀態列模糊帶內，頁首／返回鈕可能被糊；responsive-frame.js 註解寫「大廳本頁用的值」，與實際範圍不符。實機未驗。
- 橫拿、非 iPhone、其他場景不受影響（讀碼；橫拿實跑）。
