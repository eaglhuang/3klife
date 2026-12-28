# 換季補強對比（1231）：基準 131458dc39（A） 對 r40 a05b1887e6（B，四開關預設全關）

腳本：tools_node/cloud-sim/season-regress2-1231.ts（檔頭有執行指令；PC=1 跑陽性對照）
結果：scratch/season-regress2-1231/summary.txt、result.json（前次 season-regress-131458-e47c5b75fc.ts 保留未動）

## 設定
- 2 種子（20261227、20261228）× 大地圖（關／開）× 6 情境（plain、inject、hostile、era、intel、battle），共 24 格，每格 A、B 各 40 季。
- 大地圖開關以 CityStartOwners.setWorldTableOnForTest(MAP) 明確設定；大地圖開時釘 _playerSeatId=sili（同 IntelLoop 測試）。
- 扣除欄位（實際出現才扣）：只有 falseIntel 出現。

## 前次報告的錯誤（需更正）
- 前次腳本「大地圖關」格實際是開的：world-city-start-owner.v1.json 的 worldTableOn 預設 true，A、B 兩版皆然。
  舊來攻在 worldTableOn() 為真時被濾掉，所以前次 0 次來犯是量測錯誤，不是遊戲沒有來犯。
- 前次 REL／ERA 只改了 _rivals，沒有設 setRandomSource 固定亂數，也沒有設諸侯 atWar；這是逼不出來犯的主因之一。

## 四項：兩版觸發次數（40 季，兩種子合計為該格數值；每種子相同）
① 來犯（hostile，大地圖關）：A 25、B 25，差異 0。舊來攻路徑兩版同樣觸發。
   大地圖開：舊來攻 0（兩版皆然，設計如此）；諸侯對玩家宣戰（warDeclared）A 2、B 2，差異 0。
② 天下大亂（era）：大地圖關 A 10、B 10（applyEraShift 路徑）；大地圖開 A 10、B 10，另宣戰 27 次，兩版相同。差異 0。
③ 假消息（intel，season＝下一季）：世界大勢 applyFalseIntel 刪事件 A 1、B 1（兩版都有，不受 rumorHold 管）；
   來犯 25 次，rumorHold 關著時照常發生。差異 0。
④ 被擒（battle，經 recordBattle 正式入口，判定強制囚禁）：被擒 3（太守、縣令、出征支援）兩版皆 3；
   職位卸下 1（太守與縣令的職位，兩版皆然）；出征副將陣亡的職位在 vacatePosts 關著時不卸，兩版相同。差異 0。
注：被擒要把人放進出戰名單（deployedIds）、罪名用 cause 'troop'；'defeat' 與 'duel-slain' 之外的值會讓 planGeneralCaptures 整筆跳過；
    recordBattle 的 result 要用字串 'player-win'，用物件會走空結算分支。

## 全矩陣結果
- 24 格、40 季，有差異的季數合計 0（A、B 在關閉全部開關的 r40 與 131458 之間無行為差異，僅限本矩陣覆蓋到的路徑）。
- 讀檔後 save 次數 A、B 皆 0；讀檔往返差 0。

## 陽性對照（B 只開一個開關，對 A 比；seed 20261227）
- rumorHold［intel 關］：差異 40 季，抓到。來犯 A 25 → B(開) 0，撲空生效。
- rumorHold［intel 開］：差異 37 季，抓到。
- eraCities［era 關］：差異 0，沒抓到。原因：大地圖關時 eraCities 路徑（城數）不改快照，與 A 相同。
- eraCities［era 開］：差異 37 季，抓到。天下大亂 B(開) 10 次，城主與戰事欄位有差。
- tallyReclaim［inject 關］：差異 27 季，抓到（save.tallyHoldings×27），與前次 r39 結論一致。
- tallyReclaim［inject 開］：差異 27 季，抓到。
- vacatePosts［battle 關］：差異 36 季，抓到。職位卸下 A 1 → B(開) 2（出征支援被卸）。
- vacatePosts［battle 開］：差異 36 季，抓到。
結論：除 eraCities 大地圖關外，腳本都抓得到開關效果；eraCities 只能在大地圖開時量到。

## 落盤（PlayerSaveService 寫進 adapter 的 player.save）
- createSnapshot 四個鍵（progressSeq、pristine、heirCards、unificationSeen）都不在 snapshot 裡（A、B 皆然）。
- 落盤頂層多出的鍵（B 有、A 沒有）：progressSeq（含 progressSeq.n、progressSeq.at）、pristine。
- heirCards、unificationSeen 在 A、B 的落盤都沒有出現（本矩陣的情境未觸發它們的條件，不代表永遠不寫）。

## 未完成／限制
- heirCards、unificationSeen 的寫入條件本矩陣未覆蓋。
- 來犯與天下大亂的 zero-diff 只限本矩陣的 2 個種子、40 季、固定亂數 0 的 hostile 設定；不代表所有隨機情形。
- 假消息撲空計數以 applyFalseIntel 刪事件為準（A、B 都有此函式），與 rumorHold 開關的撲空（來犯被攔）分開計。
