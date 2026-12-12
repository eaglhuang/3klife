# 戰場 ally-wire：存檔新增 allyAid 欄位（知會傳承團隊）

- 來源：戰場（ally-wire，盟軍援兵接線第 1 張 PR）
- 存檔結構由傳承團隊維護，特此知會；此 PR 只新增選填欄位，版號不升。

## 新增欄位
- `PlayerSaveSnapshot.allyAid?: AllyAidSave`（天下層，規格 §5.8）
  - `version: 1`
  - `generalCooldowns: Record<generalId, { nationId, lastAidSeason, count }>`
  - `nationAskCount: Record<nationId, { season, asks, refusals }>`
  - `incomingAsks: Record<nationId, { lastAskSeason, pending?, declines }>`
  - `history: AllyAidHistoryEntry[]`（上限 `ally-aid-tuning.json` historyLimit=12）
- 空狀態不寫；舊檔缺值或型別錯誤，讀檔時由既有 `normalizeAllyAidSave` 補預設，壞單筆丟棄。
- 改動檔：GameSession.ts（snapshot／load／reset）、PlayerSaveService.ts（欄位保留）。
