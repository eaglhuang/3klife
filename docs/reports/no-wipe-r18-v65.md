# 「不清城」兩份（預設生效）

- `no-wipe-r18.patch`：底 `cloud/v66-r18`（1330590caa）。取代 r18 裡草稿版 EraShiftByCities 與「開關開著、玩家有城就不重排」那段；刪掉只測草稿簽名的 `tests/EraAndSiegeDraft.test.ts`，改由 `EraShiftByCities.test.ts` 涵蓋。
- `no-wipe-v65.patch`：底 `fbad04cdd9`，不含任何 rivalGrowth。三個檔：GameSession 一處接線＋一個小函式、新檔 EraShiftByCities.ts、測試。

行為：有城表時只有諸侯占有主城九成才大亂，玩家占九成或全占不重置；大亂時玩家的城與守軍保留，諸侯城重排，戰事盟約清掉。沒有城表照舊。不加存檔欄位。

測試（兩底各自）：EraShiftByCities 5、大亂相關套件、WorldWiring、LordWarDefense 全綠；型別 TS2304/2552/2300 = 0。全套沒跑、沒實看。
