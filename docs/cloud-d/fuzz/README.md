# 亂按長跑（D 線，2026-12-25～26）

固定種子、在 Node 無頭環境亂按玩家做得到的操作，每一步檢查不變量。**沒有改遊戲程式，沒有在 Cocos 畫面上操作過**；
畫面入口是讀呼叫端程式對照的。

## 跑法（repo 根目錄）

```bash
R="node node_modules/ts-node/dist/bin.js --transpile-only -r ./tests/register-cc-test-stub.js -r ./tests/register-tsconfig-test-paths.js --project tsconfig.test.json"
$R docs/cloud-d/fuzz/fuzz.ts --seeds=1-5 --seasons=40 --out=<目錄>          # 全系統
$R docs/cloud-d/fuzz/fuzz.ts --profile=life --seeds=1-5 --seasons=40 --out=<目錄>     # 只玩生活圈
$R docs/cloud-d/fuzz/fuzz.ts --profile=academy --seeds=1-5 --seasons=40 --out=<目錄>  # 只玩學府
$R docs/cloud-d/fuzz/market.ts --seed=1                                     # 寄售下架（需含 758db99099）
$R docs/cloud-d/fuzz/fuzz.ts --replay=docs/cloud-d/fuzz/trace-recruit-jailed.json    # 重現成功 exit 1
$R docs/cloud-d/fuzz/fuzz.ts --shrink=<trace.json> --budget=200              # 縮短操作序列
$R docs/cloud-d/fuzz/repro-dispatch-mission.ts                               # 其他 repro-*.ts 同樣，重現 exit 1
```

trace 重播依賴 `ops.ts` 內容；改了操作定義，舊 trace 可能失效。

## 跑了多少

| 批次 | 底版 | 種子×年 | 季 | 存讀檔往返 | 丟例外 |
|---|---|---|---|---|---|
| 全系統 | 7c18202897 | 50×10 | 2000 | 662 | 0 |
| 只玩生活圈 | f359fd785a | 30×10 | 1200 | 1134 | 0 |
| 只玩學府 | f359fd785a | 30×10 | 1200 | 3075 | 0 |
| 寄售下架 | 758db99099 | 40×10 | 1600 | 1302 | 0 |

## 不變量

- 通用：存檔快照內沒有 NaN／Infinity／未預期負數／壞字串；糧、兵源、名聲、民心、人口、精力、忠誠不超過上限；
  銀、黃金、靈玉、府庫、個人錢包、道具不為負；名冊／監獄不重複；同一人不同時在兩處；換季只加 1；
  存檔→重開→讀檔→再存內容一致。
- 存檔比對排除：`savedAt`、`updatedAt`、`lastSavedAt`、`writtenAt`、`revision`、`rev`、`checksum`、`commandOutbox`、`outbox`、
  `recordSeq`、`player.save.rev`、`*.bak`（前一版備份鍵）、`mentorIds`（見下）；undefined／null／空陣列視為相同。
  兩種玩法另排除 `economy.marketListings`／`marketRecords`（已知問題）。
- 寄售（market.ts，逐操作）：庫房＋未成交掛單＋本次新成交件數只能因外部來源改變；上架／下架／存讀檔不動任何錢（不收費）；
  府庫買進：府庫 −價、賣家 +價；市場時段：總金額只少 5% 稅（商人掛單免稅），玩家賣家得 `淨額 − round(淨額×0.8)`；
  季末 NPC 採購：總金額增加＝成交價合計（外部注入、免稅），玩家得兩成；赤字下架：軍糧增加＝件數×兌換值；
  本季玩家成交不超過 9 件；下架後同批不留未成交拆筆、連按兩次只退一次。
- **沒檢查**：黃金／銀／靈玉的上限（程式裡沒找到）、數值平衡、畫面文字、倉庫容量、雲端上傳、存檔寫入失敗。

## 發現

### 1. 關在監獄的武將仍可在招賢館雇用（中；總表已另有修正 12b1aa515）
名冊與監獄同時有他，之後監獄「招降」永遠失敗、可拿贖金，衍生出「派任務／打工／主事又在監獄」。
序列：打贏抓到招賢館名將 → 選「關押」→ 招賢館招募（`RecruitHallController.recruitSelected` 只查名冊）。
`repro-recruit-jailed.ts`、`trace-recruit-jailed.json`、`trace-governor-jailed.json`。36/50 種子。
f359fd785a 仍重現；修正目前只在 `origin/cloud/D-quality`。

### 2. 生活圈市場掛單與成交紀錄讀檔後消失（低～中；已回報、總表稱已修）
`core/economy/EconomySaveGuard.ts` `guardEconomySlice` 只回傳 `treasury`、`personalGold`。
`trace-market-slot-lost.json`（8 步）。46/50 種子。f359fd785a 仍重現。

### 3. 同一武將可同時打工派遣與出大廳任務（低～中，判為錯，請企劃確認）
兩步：派遣板派某人打工 → 任務牆派同一人（或反序），兩邊都成功，派遣板仍把任務中的人列為可派。
`GameSession.ts` `MATRIX_GATED_KINDS` 不含 `hallMission`／`dispatch`，`_isDispatchable`、`missionGeneralFacts` 互不檢查。
《人員占用系統Base框架規格書》寫未列例外者全部互斥。`repro-dispatch-mission.ts`。46/50 種子。

### 4. 子嗣任主事／在任務中時，「入學」仍可按，只顯示通用錯誤（低）
`AcademyFlowController._failText` 把 `E330 已被 governance 占用` 換成 `sess.err.generic`。入學令有退回。
`repro-enroll-governor.ts`。

### 不是錯：讀檔後多出 `mentorIds`
`PlayerSaveMigrations.migrateLineageRecord` 每次讀檔都把 `fatherId`／`motherId` 補進 `mentorIds`；
名冊上的 `mentorIds` 沒有任何遊戲程式讀它。`repro-mentorids.ts`。

### 寄售下架（758db99099）
40 種子沒有違反守恆。下架 3671 次（含拆筆整批 690、部分成交後 189、連按兩次 728），換季拆單 212 次。
觀察（只讀程式）：看板只顯示 5 列（`LISTING_VISIBLE_ROWS`），自己超過 5 筆掛單時，較舊的要先下架前面的才看得到。

### 排除的假警報
`lastSeasonSettled=-1`、`victoryChat.dayNo=-1`、學府紀事參數 `-20`（期中未達標扣精力）、備份鍵 `.bak` 差異。

## 成功次數與沒測到的

全系統批次（成功次數）：出戰 2776、任務 2731、事件 2413、生活練習 1869、打工派遣 1656、內政 1200、打工 1054、
市場買 1002、上架 958、靈玉商城 871、轉蛋 878、極速決戰 839、結緣 716、俘虜處置 521、監獄 517、招賢館 301、
學府入學 43（行動段 52＋換季前補完 43）、道具 193、培育 6、媒人 100、存檔 306、讀檔往返 662。
生活圈：練手藝 4201、打工 3046、看板買 2277、上架 2269、搭話 2085、送禮 2021、回信 1523、求親 1102、市場時段 1026。
學府：入學 30、行動段 262＋補完 28、事件 2587、商城 1315。

**零成功**：轉職、退役、欠薪送禮（沒走到前提）、市集賣出（背包沒有收購品）。
**沒接**：實際戰場操作（只用結算，且不照關卡解鎖順序）、道場切磋、遊歷、年榜、英靈卡／虎符／裝備穿脫、
街頭偶遇／名馬、雜貨鋪、伺服器與雲端、任何畫面元件。
**限制**：每局只有趙雲能入學；寄售的貨用 `item.grant` 補（代表練習產出／進貨）；控制器以假畫面宿主驅動。

## 市集賣出定向驗證（底版 758db99099）

`origin/test/stack-1226-c`（f8b2e4b21）仍未含寄售下架 758db99099（只在 `origin/feat/life-next-1224`），故跑在 758db99099。

- `sellflow.ts`：雜貨鋪收購（道具由店面小玩法取得）＋寄售（分季拆單、部分成交、下架退回、守恆、存讀檔）＋ economy 區塊前後比對。結果 bad=0。
- `sellmatrix.ts [--slots=N] [--expensive]`：全部成品各上架 1 件跑 40 季。

### 結論
1. 之前收購 0 次成功是亂按器沒玩店面小玩法（收購表 6 項只從小玩法取得），不是遊戲賣不掉。
2. 寄售 52 種各 1 件：48 種賣得掉。單價超過 NPC 買家上限 40 的 4 種（鍛造 45、雕刻 42、觀星 160、書法 150）NPC 不收，全上架時 40 季（每季 0、5、30 個市場時段）皆未賣出；只上架這 4 種、每季 30 時段時，武將買走 45 與 42 兩種，160 與 150 仍未賣出。寄售畫面只能用基準價上架，玩家無法降價。
3. 同時掛單筆數沒有上限（實測 52 筆）；看板只顯示 5 列。上架面板只列庫房前 6 種成品（LifePlayerListPanel MAX_ROWS=6，無翻頁；讀碼結果，未在畫面實機確認）。
4. 頂層 marketListings 讀檔逐筆相同。economy.marketListings（商人掛單，與頂層無同 id）與 economy.marketRecords（含玩家賣出紀錄）讀檔後清空。參考價程式上會用到這兩者，實跑 20 季未觀察到價格差。
