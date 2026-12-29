# 09 武將名冊：返回鈕蓋住排序欄，下半頁大片空白

- 版本：第65版（v65，本機建置，zh-TW，390x844 直屏）

## 問題
右上「返回」圓鈕壓住排序欄最右一顆（欄位被切掉一角）；名冊只有 6 列，下半頁（約 y620 以下）整片深藍空白。

## 重現步驟
1. 大廳，底列「武將」（約 x271, y813）。
2. 點「武將名冊」。
3. 看右上「返回」鈕與排序欄最右一顆。
4. 看下半頁空白。

## 嚴重度
難看

## 建議歸組
武將名冊版面（欄頭列／返回鈕位置）

## 建議修法
返回鈕移到標題列，或排序欄右側留出返回鈕寬度；名冊下半空白可縮小面板高度，或加底部資訊。

## 原始碼檔:行
assets/scripts/ui/components/GeneralListComposite.ts:517（mountBackButton, 'list.back'）；欄頭列頂端 assets/scripts/ui/core/GeneralListLayout.ts:18；版面 assets/resources/ui-spec/layouts/general-list-main.portrait.json:225（年齡欄）

## r48 是否已修
未驗

## 截圖
shots/09-general-list-back-overlap-390x844.svg

