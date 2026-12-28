# P1：抽出 `applySortieOutcome`（行為不變）

依序套在 B 線情報各包＋`lords-power-cities` 之後（`autoResolveBattle` 的敵方倍率參數是情報包加的）。
驗證：固定種子 600 場（含空隊、弱隊、強隊、三種敵方倍率）改前改後輸出逐字相同；新測試 `SortieOutcome` 2 條；CoreUxCampaign、RivalNations、IntelLoop、RivalCampaignQuota 綠；型別無新錯。全套沒跑。
