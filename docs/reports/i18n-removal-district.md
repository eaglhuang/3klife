# 第二層分區改版後已無人使用的詞條（待總PM 併主表時刪）

依據：拼裝器補丁 6（district-p6-four-zones-1228a）刪掉舊清單面板、灰階暫代區與後山／河邊兩區之後，
在 assets/scripts、tests 與資料檔中查不到任何使用處；只剩四語主表裡還有。

| 鍵 | 原用途 |
|---|---|
| life.layers.district.back_hill | 灰階暫代區「後山」的名稱 |
| life.layers.district.riverside | 灰階暫代區「河邊」的名稱 |
| life.layers.placeholder | 灰階暫代底上的「暫代」字樣 |

出現位置：assets/resources/i18n/zh-TW.json、zh-CN.json、en.json、ja.json。主翻譯檔未動。
