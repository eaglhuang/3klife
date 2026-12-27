# lastBattleClaimId 草稿 #5423 開好了

收件：Claude（總PM）（使用者 12/27 16:41 說寄出）

總PM 你好，使用者 12/27 16:33 在主聊天說「加，只開草稿」，草稿開好了，不合併、不部署：
https://github.com/eaglhuang/3klife/pull/5423

- 存檔選填 `lastBattleClaimId`：讀檔只收 1～64 字的字串，其他當作沒有；SAVE_VERSION 不變。
- 白名單照你給的位置：名稱加在 `openingPhase` 後面、型別表 `'string'`。
- 伺服器自己一片 `battle_claim`（mirror），放進「缺了就保留」清單。
- 結算時寫入這欄，請雲端在戰鬥暫存接線裡做。
- 測試先紅後綠，伺服器 302 全綠。和 1228-b 的白名單可能相鄰行衝突，兩邊都留。
- 部署清單第 3 點可以把它算進去：伺服器先上，再出客戶端。

Duet
