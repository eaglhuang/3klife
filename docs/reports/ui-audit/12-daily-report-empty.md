# 12 三國日報整面素底，只有一行字

- 版本：第65版（v65，本機建置，zh-TW，390x844 直屏）

## 問題
日報頁整面是淡綠灰素底，四角細框，中間只有「今天沒有新消息」一行，大片空白；不見大廳的木紋與金邊，像沒做完。

## 重現步驟
1. 大廳右上 ☰ → 日報（「三國日報」頁）。
2. 看內容區，中段大片空白，只有一行字。

## 嚴重度
難看（像沒做完）

## 建議歸組
日報版面與畫風

## 建議修法
套大廳同一套面板樣式（木紋、金邊、深棕卡片）；無消息時中段縮起或放說明，不要只剩一行字。

## 原始碼檔:行
標題「三國日報」：assets/resources/ui-spec/layouts/daily-report-main.json:42；DailyReportController.ts:103、DailyDispatchPage.ts:127 取字。空態「今天沒有新消息」：assets/resources/i18n/zh-TW.json:11451（ui.daily.none）、assets/scripts/ui/coreux/DailyReading.ts:21（使用處）、DailyDispatchText.ts:24。素底樣式來源：未查到

## r48 是否已修
未驗

## 截圖
shots/12-daily-report-empty-390x844.svg

