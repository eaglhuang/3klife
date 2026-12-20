# art-registry（武將美術總表）

完整規格見 `docs/遊戲規格文件/美術/武將美術總表規格.md`。本檔是入場摘要。

## 這裡放什麼

- 只放文字檔：`roster.json`、`generals/<id>.json`、`assignments.json`。
- 圖片本體**不放這裡**。正選靜態圖在 3klife 資源路徑；Spine 動畫與所有候選圖在私有 `spine-trial`。

## 七套圖

| 套 key | 內容 | 尺寸 |
|---|---|---|
| `full` | 全身立繪 | 1024×1536 |
| `bust` | 劇情半身 | 720×960（頭頂到腰下沿） |
| `avatar` | 頭像 | 256×256 |
| `chibi_full` | Q版全身 | 約 512 高，透明底 |
| `battle_spine` | 戰場Q版動畫 | Spine |
| `horse_spine` | 騎馬動畫 | Spine |
| `allure` | 性感立繪（女角專屬，男角留 `null`） | 1024×1536，透明底或場景底皆可 |

**硬規則**：allure 只限設定年齡 18 歲以上的成年女角；學府學子及任何未滿 18 或外貌偏幼的角色一律不做 allure；遊戲分級未定案前，allure 圖不進正式版本，只放 spine-trial 候選。

## roster.json

陣列，每筆：`id`、`name`（中文名）、`priority`（`P0` 開局／`P1` 主角／`P2` 其他）、`gender`（`male`／`female`）、`faction`。

## generals/<id>.json

每將一檔，`sets` 含七套（含 `allure`）。每套：

- `chosen`：正選 `{ver, owner, repo, path, commit, approvedBy, date}`，沒有則 `null`。
- `candidates`：`[{ver, owner, repo, path, status, note}]`，`status` 為 `review`／`rejected`／`superseded`。被退件與被取代的版本保留，不刪。

## assignments.json

`{"items": [...]}`，每筆：`generalId`、`set`、`ver`、`owner`（`Codex`／`小豆`／`Grok`）、`status`（`claimed`／`delivered`／`done`／`released`）、`claimedAt`。

**同一將、同一套同時只能一人。**

## 流程

認領（寫 assignments）→ 產出候選 → 驗收（總PM或使用者）→ 選為正選（舊正選改 `superseded`）→ 打包。

取代既有正選要使用者同意。

## 版本號

`r1` 起，每次重交 +1。

## 分工（2026-12-20）

- Codex、小豆：畫 `full`、`bust`、`avatar`、`chibi_full`。
- Grok：`battle_spine`、`horse_spine`，以及工具。
- 同一將不同套可不同人，同一套只一人。
