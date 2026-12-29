r58 驗收（產物 /tmp/claude-0/s/860231041128/scratchpad/r79/out）
## 1 雙向換存檔（樣本：fresh、Y3S1）
綠 r57存→r58讀 fresh：讀入不報錯 是（錯誤 0）；關鍵欄位 一致；逐鍵差異 0 項
   rev：入 2 → 寫入端存 3 → 讀取端存 4（斷言 +1、+1）：綠
   讀前／讀後 年份 1→1 季節 1→1 主將 zhang-fei→zhang-fei 卡組 []→[] 資源鍵 9→9
綠 r58存→r57讀 fresh：讀入不報錯 是（錯誤 0）；關鍵欄位 一致；逐鍵差異 0 項
   rev：入 2 → 寫入端存 3 → 讀取端存 4（斷言 +1、+1）：綠
   讀前／讀後 年份 1→1 季節 1→1 主將 zhang-fei→zhang-fei 卡組 []→[] 資源鍵 9→9
綠 r57存→r58讀 Y3S1：讀入不報錯 是（錯誤 0）；關鍵欄位 一致；逐鍵差異 0 項
   rev：入 312 → 寫入端存 313 → 讀取端存 314（斷言 +1、+1）：綠
   讀前／讀後 年份 3→3 季節 1→1 主將 zhang-fei→zhang-fei 卡組 []→[] 資源鍵 13→13
綠 r58存→r57讀 Y3S1：讀入不報錯 是（錯誤 0）；關鍵欄位 一致；逐鍵差異 0 項
   rev：入 312 → 寫入端存 313 → 讀取端存 314（斷言 +1、+1）：綠
   讀前／讀後 年份 3→3 季節 1→1 主將 zhang-fei→zhang-fei 卡組 []→[] 資源鍵 13→13
## 2 出戰：r58 fresh 進編制頁
綠 編制頁出戰（r58，fresh）：主將 zhang-fei 可出戰 是（probe leadOk True，barred False）；卡組 ["tiger-tally-cavalry-shock", "tiger-tally-infantry-wall", "tiger-tally-shield-line", "tiger-tally-archer-volley"] 按鈕出戰 True，阻擋 null；執行例外 None
總結束碼 0（0 全綠；1 有紅；2 有失敗）
