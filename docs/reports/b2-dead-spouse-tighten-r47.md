# B2：死配偶替換版（排 v67；底 r47，r45 也套得上）

## 併入順序
1. docs/patches/dead-spouse-slot-r45.patch
2. docs/patches/dead-spouse-tighten-r47.patch（必須跟第 1 件一起併；單併第 1 件有誤判）
3. docs/patches/spouse-cap-level-on-deadspouse-r45.patch（名額看領地等級，等總PM）。第 3 件放在第 2 件前或後都套得上。

## 修了什麼
存檔時，沒標來源的靈卡會全部標成本局。舊局殘卡存一次、重開後，同 id、不在名冊的在世配偶會被判死。
改成：靈卡死亡時點必須落在「成婚～現在」才算死，換算不了就當活著。

## 測試
- 舊局殘卡存一次、全新 session 讀檔，在世配偶仍佔名額（死亡早於成婚、晚於現在兩例；修前紅、修後綠）。
- r47 上：DeadSpouseSlot 20/20、SpouseCapHallLevel 2/2、守門三支過、tsc 0。

## 殘餘限制（待總PM裁）
別局殘卡的死亡季剛好落在「成婚～現在」，仍會誤判。要堵死得在靈卡上多記「在哪局死的」。
