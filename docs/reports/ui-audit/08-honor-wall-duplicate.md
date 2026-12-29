# 08 榮譽牆狀態列重複且中段空白

- 版本：第65版（v65，本機建置，zh-TW，390x844 直屏）

## 問題
「進行中：第1年（目前第1名・0分）」同一行出現兩次，中段大片黑底空白。

## 重現步驟
1. 大廳，右上 ☰ →「紀錄」→「榮譽牆」。

## 嚴重度
難看

## 建議歸組
榮譽牆版面

## 建議修法
只留一處狀態列；無資料時中段區域縮起或放提示字。

## 原始碼檔:行
assets/resources/i18n/zh-TW.json:4554；assets/resources/ui-spec/layouts/honor-wall-panel-main.json:55；重複來源未查到

## r48 是否已修
未驗

## 截圖
shots/08-honor-wall-duplicate-390x844.svg

