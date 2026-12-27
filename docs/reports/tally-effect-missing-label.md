# 虎符「效果待補」補標（底 4bd60cc701）

補丁：`docs/patches/tally-effect-missing-label.patch`。沿用文字鍵 `ui.tally.card.pending_effect`，沒新增句子。

- 兵種資訊面板、虎符詳情（橫版摘要第一行；直版摘要區）：殼戰法卡與下列四張都標。有效卡與 `tiger-passive-*` 被動卡不標。
- 四張手寫卡屬實：`tiger-charge`、`shield-wall-slam`、`fortress-line`、`volley-barrage` 沒有 profile，執行器裡也沒有任何 resolver 接（實跑 `canResolve`），施放只會回 `no-resolver`。
- **只改標示**：這四張卡面與長按沒有標、仍可出陣（改卡面判定會連帶灰掉不能出陣，屬戰鬥規則，沒動）。要不要處理請裁。
- 目錄 40 張卡，標到 23 張（殼 19＋上述 4）。
- 測試：新增 `tests/TallyEffectMissingLabel.test.ts` 3 過；全測 23967 過／5 紅（已知缺美術）；全檔型別 TS2304／TS2552＝0。沒實機看畫面。
