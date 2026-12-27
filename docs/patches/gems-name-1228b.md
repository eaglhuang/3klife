# gems 一律叫「靈玉」(1228b)

## 精元是什麼
百寶閣兩版（ShopMainController／ShopChooseController）扣的是 LocalGachaService 的 `gems` 欄位
（LobbyShopPanels → LobbyScene ctx.spendGems → spendCurrency('gems')）；轉職令（JobChangeController）走
`wallet.spend { currency: 'gems' }`。所以「精元」就是 gems，全部改名。

## 改了什麼
- SeasonWrapFill 寶玉→靈玉（含 i18n-requests/season-wrap-stage2.json）
- 百寶閣兩版、轉職令與其版面：精元→靈玉
- 許願池「玉」、大廳城池資源列「玉」、抽卡錯誤訊息「鑽石」、賽季通行證「精元 ×100」→靈玉
  （通行證這格只記錄、沒有實際入帳，未更動）
- 測試字串同步

## i18n
zh-TW 翻譯檔裡的 shopChoose 舊鍵仍是「精元」且會蓋過內建字，所以含貨幣名的 6 句改用新鍵
shopChoose.jade.{short,error,price,cant,lack,after}（i18n-requests/PROG-gems-name-1228b.json）。
譯好前：繁中顯示內建「靈玉」，en／ja／zh-CN 沿用舊鍵譯文（shopChooseTranslator）。
舊鍵可由翻譯管理者之後清掉。

## 未動
主翻譯檔、程式註解裡的「精元」（LobbyScene、AccelerateCard、ItemShopPricing 等）、競技場段位「鑽石」（不是貨幣）。
