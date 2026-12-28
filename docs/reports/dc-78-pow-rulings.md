# dc-78：總PM 16:44 俘虜六項（?powFour=1）

底 `cloud/v66-r34`（a3dc1db14b），直接套 `docs/patches/dc-78-pow-rulings.patch`。相關套件與守門通過、型別 356/0；沒跑整套、沒看畫面、沒上真機。數值都在 `data/pow-four.json`（暫定）。

1. 花錢招募：畫面四格原本就沒有，這次連程式入口也擋掉（`recruit` 回 null）；送禮只提高成功率。
2. 忠誠 ≥ `tutorOnlyLoyalty`(80) 的只肯當教官（自動入名單、跳告知窗）。不符教官資格（未成年、年齡不明）的照舊當武將。
3. 好感 ≥ `recallFriendship`(70)：大廳點他出現「勸上陣」，成功率 `recallRate`(40%)，每季一次。**次數只在記憶體，讀檔後可再試**；要擋需新存檔欄位（活教官 id → 季序），沒有加。忠於舊主而當教官的人，好感夠高也可以勸（裁定沒排除，請確認）。
4. 俸祿 `instructorPayRate`(0.5)：黃金與糧薪都減半；商業稅與開局府庫仍按全額階級算。
5. 放走名聲改加玩家名聲，同一人只給一次（powFour 開著就套用，不必另開 personalSortie）。
6. `beheadGrudge: false`：斬首不結仇，名聲與邦交照降。
