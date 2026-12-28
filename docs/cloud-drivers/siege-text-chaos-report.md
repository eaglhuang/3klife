# 守城窗文字與天下大亂門檻參數

補丁 `docs/patches/siege-text-chaos-r32.patch`。套用順序：`cloud/v66-r32`（9ad0ce550e，未含坐大走查補丁）→ `hegemon-loop-r29.patch` → 本補丁。路徑省略 `assets/scripts/`。

## ① 守城窗（只改字）
`?rivalGrowth=1` 時內文換新鍵；關著時原文不動。

| 情況 | 鍵 | 內容 |
|---|---|---|
| 到期會丟城 | `battle.lordwar.body_siege` | 打輸不丟城、掠軍糧、敵軍收兵；城名、剩幾季、到期沒守丟城 |
| 主城／最後一城 | `battle.lordwar.body_siege_safe` | 同上；不應戰也不會丟，到期敵軍收兵 |

依據：打輸走 `keepCity=true`（`GameSession._settleLordDefense`），戰事以收兵結束；到期走 `cityCanFall`（從沒守過、非主城、非最後一城才丟）。分流直接用 `peekPlayerSieges()`。申請檔 `i18n-requests/PROG-siege-text-1228.json`。
限制：「最後一座城」是開窗當下判定；之後城數增加，到期就會丟。

## ② 天下大亂門檻
`assets/resources/data/rival-growth.provisional.json` 的 `eraShift`：`domainRatio` 0.9、`consecutiveSeasons` 1（預設同現況）。放在既有資料檔以免新增資源檔；這兩項不受 `?rivalGrowth=1` 限制。

限制：
- 連續季數只記在記憶體，不加存檔欄位。讀檔或開新局歸零，設大於 1 時讀檔會讓大亂延後。現有戰事紀錄有上限、且缺連鎖陷城與滅國清城的完整歷史，推不回過去各季占比。
- 每季累計，仍只在年度季重排。
- 只作用在有城表的判定；沒有城表的舊規則仍用原本常數。

## 驗證
`tsc -p tsconfig.test.json` 0 錯；相關 suite 56／56（含 I18nMissingKeys、UiSelfDrawGuard）；resource-bypass、api-bypass 無新增。沒有真機目視。
