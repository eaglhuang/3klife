**通過：v64 四份舊存檔直接升 f0ce4aab39 沒掉資料（天下開/關皆過），套 fix.patch 後典禮停住那份四件事補做且只做一次；28278ffba8 對照也過。**（無引擎、無真機）
## 結果
| 跑法 | 結束碼 |
|---|---|
| run.sh f0ce4aab39 | 0 |
| WORLD_ON=1 run.sh f0ce4aab39（61 城、無無主城） | 0 |
| NO_CEREMONY=1 run.sh 28278ffba8（本身 worldTableOn=true） | 0 |
- f0ce4aab39 的 worldTableOn=false，預設不建 worldCities；換底到 v65 候選（true）後會自動檢查。
- 筆數（原→存再讀→8 季後）：名冊 13/22/31/19 不變；虎符 3、裝備列 5、家族 3、配偶 1、待處置 2、收押 1 不變；領獎記號只增；我方被俘 1→0（late，續玩中解除，名冊未少）。
- 讀存只有 roster 數值變（學府結業補值），天下開時另增空的天下欄位。
- 典禮補做：帳本 1→2、榮譽牆 [1]、人生檔案 0→1、首年目標名次 null→4；同行程與重開再叫回傳 0、銀兩 1260 不變。
- fix.patch 套不上 28278ffba8（LobbySeasonPanels.ts:15），對照組未跑補做檢查；換底時需重做 patch。
## 順帶發現（未深查）
- v64 舊檔的年榜帳本年份可能停在 1（現年 11，自動玩沒看典禮所致），影響 save-order.md 方案 B 的判斷式。
## 限制
- 續玩直呼 advanceSeason，未走大廳按鈕、守城、季末掛單/發薪、戰鬥。
- 虎符、裝備、部分俘虜、典禮檔的戰功為腳本補入。
檔案：run.sh、README.md、check.py、run.ts、gen.sh、saves/、o/<sha>/result.txt、save-order.md
