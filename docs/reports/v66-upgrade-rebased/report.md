**通過（附一項觀察）：v64→v66、v65→v66 在 2fec02178f 上欄位與筆數沒掉，典禮停住檔的賞賜不重不漏（結束碼 0 等級；無引擎、無真機）。**
## 範圍
- A：v64 四份（start/mid/late/典禮停住）＋典禮停住後又玩兩季的 cerlater。
- B：fe7aeec738 從新開局自動玩出（FY=1、天下開）start／mid(Y2S3)／late(Y5S1)／cer(Y2S1)；另 cernopay（入帳前中斷）、ceropen（典禮開了沒播完）、cerseen（播完）、cerlater。
- 每份：讀入→存→再讀→進大廳（restore＋retry＋收下賞賜按兩次）→重開兩次→換季→續玩 8 季→存再讀。
## 典禮補做（第一次進大廳；重開兩次與收下賞賜皆零變動）
| 檔 | 銀兩 | yearEnd 領獎鍵 | 榮譽牆 | 大事 | 首年目標名次 | 年榜年份 |
|---|---|---|---|---|---|---|
| v64-cer / cerlater | 1260 / 1340 不變 | 1 筆不增 | [1] | +1 | 補 4 | 1→2 |
| v65-cer / cerlater / mid | 1365 / 1445 / 1445 不變 | 1 筆不增 | [1] | 0 | 補記 | 1→2 |
| v65-ceropen | 1365 不變 | 1 筆不增 | [1] | 0 | 已記、不變 | 1→2 |
| v65-late | 3245 不變 | year 1～4 各 1 | [4] | 0 | 不變 | 1→5 |
| v65-cernopay | 795→1295（+500 一次） | 0→1 | [1] | 0 | 補記 | 1→2 |
- 道具、轉蛋錢包全部不變；cerseen 與無停住典禮的檔回傳 0、什麼都不動。續玩跨年每年 yearEnd 鍵與榮譽牆各恰一筆。
## 觀察（非本次引入的重複／漏發，請裁定）
- **v65 第 2 年中途升級會清掉第 2 年已累積的年榜數據**：fe7 沒看典禮時帳本停在第 1 年、第 2 年戰績併入；v66 補做時整本歸零。v65-mid 帳本數值合計 13419（v65-cer 剛結算時 8015），進大廳後歸零。重現：`run.sh 2fec02178f` 後比 `saves/v65-mid.json` 與 `o/2fec02178f/v65-mid-lobby.json` 的 annualRanking.ledger。
- 只補上一年：v65-late 第 1～3 年榮譽牆永久缺（銀兩當年已入帳），屬現行設計。
- governanceEvent 換季後可能消失：每季重擲、可為空（GameSession.ts 約 10185 行），check.py 已排除。
## 限制
- 換季直呼 advanceSeason，未走大廳按鈕；「進大廳」是依序呼叫 LobbySeasonPanels 的函式，未開典禮畫面。
- late 的配偶／俘虜／虎符／裝備、ceropen／cerseen 為腳本呼叫補入；「我方被俘」v65 檔沒有（v64-late 有 1）。
## 檔案
run.sh <SHA>（兩條一起，約 3 分）、gen.sh（重做 v65 檔）、gen65.ts、run.ts、check.py（沿用 ../u66/check.py 的比對函式）、saves/、o/2fec02178f/result.txt
