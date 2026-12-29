# 14 風雲榜標題與×壓在大廳頂列上，整片空白像空殼

- 版本：第65版（v65，本機建置，zh-TW，390x844 直屏）

## 問題
風雲榜標題「天下風雲榜・即時風向」與右上「×」壓在大廳頂列（許昌／我軍、第1年1季）上。榜單本體中段大片深藍空白，只有「目前還沒有可展示的名次。」一行，像空殼。

## 重現步驟
1. 大廳右上 ☰ → 風雲榜。
2. 看上緣：標題與 × 壓在頂列上。
3. 看中段：大片深藍空白，只有一行字。

## 嚴重度
難看（輕，空殼感）

## 建議歸組
風雲榜標題列與空態版面

## 建議修法
榜單面板下移或頂列收起，讓標題與 × 不壓在大廳頂列；無名次時中段縮起或放說明，不要整片空白。

## 原始碼檔:行
標題「天下風雲榜・即時風向」：assets/resources/ui-spec/layouts/lobby-ranking-board-main.json:42、assets/resources/i18n/zh-TW.json:5517（ui.lobbyranking.title）。空態「目前還沒有可展示的名次。」：zh-TW.json:5520、assets/scripts/ui/core/LobbyRankingBoardController.ts:103。標題壓頂列的層級與位置：未查到

## r48 是否已修
未驗

## 截圖
shots/14-annual-ranking-title-overlap-390x844.svg

