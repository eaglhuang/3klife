# 坐騎與放走名聲存檔欄位（r33）
套用順序：`cloud/v66-r33`（824d55e312）→ `cloud/D-quality` 的 `fields-base-r33-inc.patch` → `mount-1-2-r31.patch` → `mount-save-r33.patch`。
坐騎（`?mount=1`）：存 `mounts`；id＝「馬種~季＋來源鍵」、y＝開局起第幾年、h＝騎乘者；同馬一筆、一人一匹、上限 40。
自家騎乘者死亡／離隊／被俘，馬回馬廄；敵將的馬不動。開關關著不寫鍵、檔裡原欄位原樣帶回。
取得／配馬／換馬／換下只有 GameSession 介面（acceptMountOffer、assignMountTo、unassignMountOf），畫面尚未接；付款由呼叫端處理。
放走名聲：現有「同一人只給一次」受 `?personalSortie=1` 控制，`prisonerFameClaimed` 照同一開關讀寫。
「已死亡」判斷為 `isSaveExtraPersonDead(id)`；底座補丁尚無注入點，未接清理。
舊坐騎裝備不轉換（待裁定）；關著開關期間離隊的人，再開時無法辨認，馬仍掛在他身上。
驗證：tsc 0 錯；坐騎／存檔／俘虜等 34 檔 272 項全過；check-resource-bypass、check-api-bypass 通過（基準檔未改）。
新增測試 `tests/MountSave.test.ts`；沒有新增 .meta、翻譯鍵或版號變更。
