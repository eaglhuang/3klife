# 家傳奧義：只算父母傳下的

`heir-ultimate-count-r26.patch`：直接套 cloud/v66-r26（875f02919f）。不加存檔欄位、不寫回存檔。
- `withInheritedUltimates` 併入時，依紀錄裡的來源父母（`sourceParentUid`）在奧義格打上 `inheritedFromGeneId`；統軍加成與評等原本就數這個欄位。
- 自己欄位裡本來就有、父母也傳的那一招：算一次。
- 出貨係數是 0，戰場數值目前不變；`?commandRating=1` 的評等會算進去。

## 一個解讀要確認
目前四個寫入來源（培育覺醒、學府覺醒、結業贈送、家學）招式都取自父母奧義、都記了來源父母，所以全部算「父母傳下的」。
如果裁定的「自己覺醒的不算」是指**培育／學府覺醒**那兩種，現有資料分不出覺醒與贈送（同一種紀錄），要新增一個存檔欄位（`inheritedUltimates[].via`），請列給 D 線併總表。

HeirUltimateCount 2 條與奧義／統軍／評等相關 73 套件綠，型別 0。全套沒跑。
