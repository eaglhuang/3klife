<!-- doc_id: doc_ai_0022 -->
# Agent Briefs CheckList

## 生活場景美術第三批

| 任務 | 場景 | 狀態 |
|---|---|---|
| [PROG-2-10518](tasks/PROG/PROG-2-10518.md) | 政事廳 gov_hall | in-review |
| [PROG-2-10519](tasks/PROG/PROG-2-10519.md) | 射箭場 mil_range | in-review |
| [PROG-2-10520](tasks/PROG/PROG-2-10520.md) | 演武場 mil_arena | in-review |
| [PROG-2-10521](tasks/PROG/PROG-2-10521.md) | 客棧 mkt_inn | in-review |
| [PROG-2-10522](tasks/PROG/PROG-2-10522.md) | 河畔 out_river | in-review |
| [PROG-2-10523](tasks/PROG/PROG-2-10523.md) | 林間 out_forest | in-review |

## 生活場景美術第四批

| 任務 | 場景 | 狀態 |
|---|---|---|
| [PROG-2-10528](tasks/PROG/PROG-2-10528.md) | 藥鋪 mkt_pharmacy | in-progress |
| [PROG-2-10529](tasks/PROG/PROG-2-10529.md) | 書房 gov_library | in-progress |
| [PROG-2-10530](tasks/PROG/PROG-2-10530.md) | 私塾 edu_tutor | in-progress |
| [PROG-2-10531](tasks/PROG/PROG-2-10531.md) | 木匠鋪 mkt_carpenter | in-progress |
| [PROG-2-10532](tasks/PROG/PROG-2-10532.md) | 裁縫鋪 mkt_tailor | in-progress |
| [PROG-2-10533](tasks/PROG/PROG-2-10533.md) | 樂坊 edu_music | in-progress |

## ATM 獨立審核減負試行（2026-09-16）

- 計畫：[獨立審核試行](../ai_atomic_framework/atm-product-proof/independent-review-pilot-plan.md)
- ATM-0-0016～ATM-0-0025：10 張卡已於 2026-09-16 完成審核試行與停止規則結案；卡片及狀態真相見 `docs/tasks/tasks-atm.json` 指向的既有分片。結案不代表 npm、CI 或外部 A/B 產品證明完成。
- 先完成目標、校準、基線，再執行三張既有 PRF 工作的審核試行；禁止把本批開卡當成產品交付。

## UI 量產新增檢查

- 新 UI 任務預設必須走：`template family -> content contract -> skin fragment -> smoke route -> docs backwrite`
- 開卡或接卡時，先對照 [UI-task-card-template.md](C:\Users\User\3KLife\docs\agent-briefs\UI-task-card-template.md (doc_task_0132)) (doc_task_0132)
- 若任務卡沒有 `template_family / content_contract / skin_fragments / smoke_route / docs_backwritten`，視為尚未收斂完成，不應直接進入大量實作

本表是任務卡總覽。狀態更新時，必須同步修改：
- 任務卡本身
- 對應 docs/tasks/*.json 或 docs/ui-quality-tasks/*.json shard
- 需要時重建 docs/ui-quality-todo.json aggregate 與 	asks_index.md (doc_task_0002)
- 本檔

共通硬規則以 [keep.md](C:\Users\User\3KLife\docs\keep.md (doc_index_0011)) (doc_index_0011) 為準。

## 執行前檢查

1. 這次工作是否已有任務卡。
2. 若沒有，而且不是小錯字或一次性查詢，先開卡。
3. 若決定開始做，先鎖卡：`status=in-progress`、補 `started_at` / `started_by_agent`、更新 `notes`。
4. 若是 bug 修復，可以先做最小修補，但仍要保留可追蹤性與單一問題範圍。
5. 若範圍擴大，先更新 `related / depends / notes`，必要時補開新卡。
6. 準備 commit 前，確認這批變更能對回單一卡號、單一主題或單一 bug。

## 武將生活層 Q 版頭像與茶館排程

- [PROG-2-10280](tasks/PROG/PROG-2-10280.md)：十位武將 Q 版頭像，進行中；先做孫尚香、大喬、小喬、黃月英、貂蟬，再做魯肅、司馬懿、周瑜、劉備、趙雲。規格為 512×512 透明 PNG、正面微側、僅頭部至下巴或脖子，女性優先。
- 下一階段：PROG-2-10281 茶館 A 五項交付，待本批頭像完成後接手。
- 之後依 PM 隊列製作武將四件組；半身像不可露腰帶。

## 市井生活場景首批樣稿

- [PROG-2-10374](tasks/PROG/PROG-2-10374.md)：依 PM 裁定製作鐵匠鋪背景與鍛造活動插圖兩張樣稿；先送 PM 審核，通過後再量產其他店面與技能插圖。
- 交付路徑：`assets/resources/life/mkt/blacksmith/mkt_smithy_sample_0001.png`、`assets/resources/life/skill-art/smithing.png`。

## UI 視覺介面系統

| 優先級 | 卡號 | 簡單描述 | 狀態 | 完成度% | Owner |
|---|---|---|---|---|---|
| P0 | [UI-1-0001](tasks/UI-1-0001.md (doc_task_0009)) (doc_task_0009) | 搬遷 `nav_ink` 按鈕 family 至 runtime 路徑 | done | 100% | Agent2 |
| P0 | [UI-1-0002](tasks/UI-1-0002.md (doc_task_0010)) (doc_task_0010) | 搬遷 `paper_utility` 按鈕 family 至 runtime 路徑 | done | 100% | Agent2 |
| P0 | [UI-1-0003](tasks/UI-1-0003.md (doc_task_0011)) (doc_task_0011) | 搬遷 `warning` 按鈕 family 至 runtime 路徑 | done | 100% | Agent2 |
| P0 | [UI-1-0004](tasks/UI-1-0004.md (doc_task_0012)) (doc_task_0012) | 產生共用 shadow 與 noise 紋理 | not-started | 0% | Agent2 |
| P0 | [UI-2-0001](tasks/UI-2-0001.md (doc_task_0025)) (doc_task_0025) | 更新 `lobby-main-default` skin 指向 `nav_ink` | done | 100% | Agent1 |
| P0 | [UI-2-0002](tasks/UI-2-0002.md (doc_task_0026)) (doc_task_0026) | 更新 `duel-challenge-default` skin 指向 `paper_utility` | done | 100% | Agent1 |
| P0 | [UI-2-0021](tasks/UI-2-0021.md (doc_task_0045)) (doc_task_0045) | 修復 PreviewInEditor 的 SpriteFrame 路徑解析 | done | 100% | Agent1 |
| P1 | [UI-2-0003](tasks/UI-2-0003.md (doc_task_0027)) (doc_task_0027) | 新增 parchment 系列 design token | done | 100% | Agent1 |
| P1 | [UI-2-0004](tasks/UI-2-0004.md (doc_task_0028)) (doc_task_0028) | 新增淺底專用 label-style 變體 | done | 100% | Agent1 |
| P1 | [UI-2-0006](tasks/UI-2-0006.md (doc_task_0030)) (doc_task_0030) | 驗證 shared button family 的 border 20px 規範 | done | 100% | Agent1 |
| P1 | [UI-2-0007](tasks/UI-2-0007.md (doc_task_0031)) (doc_task_0031) | 為多個 skin 補上 shadow slot 定義 | done | 100% | Agent1 |
| P1 | [UI-2-0008](tasks/UI-2-0008.md (doc_task_0032)) (doc_task_0032) | 建立 item-cell 標準 skin fragment | done | 0% | Agent1 |
| P1 | [UI-2-0009](tasks/UI-2-0009.md (doc_task_0033)) (doc_task_0033) | 建立 common-parchment skin fragment | done | 0% | Agent1 |
| P1 | [UI-2-0010](tasks/UI-2-0010.md (doc_task_0034)) (doc_task_0034) | 為 `UIPreviewBuilder` 加入 shadow layer 渲染 | done | 85% | Agent1 |
| P1 | [UI-2-0011](tasks/UI-2-0011.md (doc_task_0035)) (doc_task_0035) | 為 `UIPreviewBuilder` 加入 noise overlay | done | 100% | Agent1 |
| P1 | [UI-2-0012](tasks/UI-2-0012.md (doc_task_0036)) (doc_task_0036) | `duel.btn.accept` 對齊 `equipment.primary` | done | 100% | Agent1 |
| P1 | [UI-2-0013](tasks/UI-2-0013.md (doc_task_0037)) (doc_task_0037) | lobby / popup / duel 首批 skin 補 shadow slot | done | 100% | Agent1 |
| P1 | [UI-2-0014](tasks/UI-2-0014.md (doc_task_0038)) (doc_task_0038) | general / support / shop / gacha 群組補 shadow slot | done | 100% | Agent1 |
| P1 | [UI-2-0015](tasks/UI-2-0015.md (doc_task_0039)) (doc_task_0039) | battle / system 群組補 shadow slot | done | 100% | Agent1 |
| P1 | [UI-2-0016](tasks/UI-2-0016.md (doc_task_0040)) (doc_task_0040) | 補齊 popup / Layout / legacy shadow 覆蓋 | done | 60% | Agent1 |
| P1 | [UI-2-0017](tasks/UI-2-0017.md (doc_task_0041)) (doc_task_0041) | 修補 general-detail bleed slot 缺失 | done | 100% | Agent1 |
| P1 | [UI-2-0018](tasks/UI-2-0018.md (doc_task_0042)) (doc_task_0042) | 補上 screen-driven preview harness | done | 100% | Agent1 |
| P1 | [UI-2-0019](tasks/UI-2-0019.md (doc_task_0043)) (doc_task_0043) | 對齊 D-2 QA 目標與 target family | done | 100% | Agent1 |
| P1 | [UI-2-0020](tasks/UI-2-0020.md (doc_task_0044)) (doc_task_0044) | 補上 shared light-surface carrier | done | 0% | Agent1 |
| P1 | [UI-2-0022](tasks/UI-2-0022.md (doc_task_0046)) (doc_task_0046) | `general-list` 升級正式九宮格皮膚 | done | 100% | Agent1 |
| P1 | [UI-2-0023](tasks/UI-2-0023.md (doc_task_0047)) (doc_task_0047) | 完成 headless preview screenshot 流程 | done | 100% | Agent1 |
| P1 | [UI-2-0024](tasks/UI-2-0024.md (doc_task_0048)) (doc_task_0048) | 拆分 `UIPreviewBuilder.ts` 降低風險 | completed | 100% | Agent1 |
| P1 | [UI-2-0025](tasks/UI-2-0025.md (doc_task_0049)) (doc_task_0049) | 對齊 `Gacha` preview contract | done | 100% | Agent1 |
| P1 | [UI-1-0005](tasks/UI-1-0005.md (doc_task_0013)) (doc_task_0013) | 產生水平 Tab active/inactive sprites | done | 100% | Agent2 |
| P1 | [UI-1-0006](tasks/UI-1-0006.md (doc_task_0014)) (doc_task_0014) | 產生 bleed overlay sprites | done | 100% | Agent2 |
| P1 | [UI-1-0007](tasks/UI-1-0007.md (doc_task_0015)) (doc_task_0015) | 產生 dark_metal frame/fill/bg sprites | done | 100% | Agent2 |
| P1 | [UI-1-0008](tasks/UI-1-0008.md (doc_task_0016)) (doc_task_0016) | 產生 circle_icon sprites | done | 100% | Agent2 |
| P1 | [UI-1-0010](tasks/UI-1-0010.md (doc_task_0018)) (doc_task_0018) | 產生 badge sprites | done | 100% | Agent2 |
| P1 | [UI-1-0011](tasks/UI-1-0011.md (doc_task_0019)) (doc_task_0019) | 產生 gold_cta frame/fill/bg sprites | done | 100% | Agent2 |
| P1 | [UI-1-0012](tasks/UI-1-0012.md (doc_task_0020)) (doc_task_0020) | 建立 `validate-skin-contracts.js` | done | 100% | Agent2 |
| P1 | [UI-1-0013](tasks/UI-1-0013.md (doc_task_0021)) (doc_task_0021) | 建立 frame sprite 金色邊緣掃描 | done | 100% | Agent2 |
| P1 | [UI-1-0014](tasks/UI-1-0014.md (doc_task_0022)) (doc_task_0022) | `LobbyMain` 正式截圖與 notes 回填 | done | 100% | Agent2 |
| P1 | [UI-1-0015](tasks/UI-1-0015.md (doc_task_0023)) (doc_task_0023) | `ShopMain/Gacha` 正式比較與 notes 回填 | done | 100% | Agent2 |
| P1 | [UI-1-0016](tasks/UI-1-0016.md (doc_task_0024)) (doc_task_0024) | `DuelChallenge` mixed-family QA | done | 100% | Agent2 |
| P2 | [UI-2-0005](tasks/UI-2-0005.md (doc_task_0029)) (doc_task_0029) | button-skin 新增 selected 第四態 | done | 100% | Agent1 |
| P2 | [UI-1-0009](tasks/UI-1-0009.md (doc_task_0017)) (doc_task_0017) | 產生 diamond_tab sprites | done | 100% | Agent2 |

## HTML-to-UCUF Plan5 Tooling

| 優先級 | 卡號 | 簡單描述 | 狀態 | 完成度% | Owner |
|---|---|---|---|---|---|
| P0 | [PROG-2-0001](tasks/PROG-2-0001.md (doc_task_0177)) (doc_task_0177) | 建立 Plan5、任務卡與 shard bootstrap | done | 100% | GitHubCopilot |
| P0 | [PROG-2-0002](tasks/PROG-2-0002.md (doc_task_0178)) (doc_task_0178) | HTML-to-UCUF 舊規則與衝突流程審計 | done | 100% | GitHubCopilot |
| P0 | [PROG-2-0003](tasks/PROG-2-0003.md (doc_task_0179)) (doc_task_0179) | final gate 低分診斷與 nextFixes 契約 | done | 100% | GitHubCopilot |
| P0 | [PROG-2-0004](tasks/PROG-2-0004.md (doc_task_0180)) (doc_task_0180) | CSS semantics extraction parity | done | 100% | GitHubCopilot |
| P0 | [PROG-2-0005](tasks/PROG-2-0005.md (doc_task_0181)) (doc_task_0181) | UCUF runtime renderer parity closure | done | 100% | GitHubCopilot |
| P1 | [PROG-2-0006](tasks/PROG-2-0006.md (doc_task_0182)) (doc_task_0182) | source-derived spec authority hardening | done | 100% | GitHubCopilot |
| P1 | [PROG-2-0007](tasks/PROG-2-0007.md (doc_task_0183)) (doc_task_0183) | 95% pixel fidelity regression matrix | open | 0% | GitHubCopilot |
| P1 | [PROG-2-0008](tasks/PROG-2-0008.md (doc_task_0184)) (doc_task_0184) | html-to-ucuf skill Plan5 workflow rewrite | done | 100% | GitHubCopilot |

## Harness Engineering Rollout

| 優先級 | 卡號 | 簡單描述 | 狀態 | 完成度% | Owner |
|---|---|---|---|---|---|
| P0 | [HARN-ART-0001](tasks/HARN/HARN-ART-0001.md) | 建立 Turn Artifact Schema 與版本契約 | done | 100% | GitHubCopilot |
| P0 | [HARN-ART-0002](tasks/HARN/HARN-ART-0002.md) | 建立 Turn Artifact Validator CLI | done | 100% | GitHubCopilot |
| P1 | [HARN-ART-0003](tasks/HARN/HARN-ART-0003.md) | 建立 Turn Artifact Storage Policy | done | 100% | GitHubCopilot |
| P1 | [HARN-ART-0004](tasks/HARN/HARN-ART-0004.md) | 讓 Finalize 使用標準 Artifact 預設路徑 | done | 100% | GitHubCopilot |
| P0 | [HARN-HDO-0001](tasks/HARN/HARN-HDO-0001.md) | 建立 Handoff Diff Validator Core | done | 100% | GitHubCopilot |
| P0 | [HARN-HDO-0002](tasks/HARN/HARN-HDO-0002.md) | 建立 Handoff Diff Validator Fixtures | done | 100% | GitHubCopilot |
| P1 | [HARN-HDO-0003](tasks/HARN/HARN-HDO-0003.md) | 將 Handoff Diff Validator 接入 Finalize | done | 100% | GitHubCopilot |
| P1 | [HARN-HDO-0004](tasks/HARN/HARN-HDO-0004.md) | 將 Task Lock Scope 納入 Handoff Validator | done | 100% | GitHubCopilot |
| P1 | [HARN-TRC-0001](tasks/HARN/HARN-TRC-0001.md) | 定義 Execution Trace Event Schema | done | 100% | GitHubCopilot |
| P1 | [HARN-TRC-0002](tasks/HARN/HARN-TRC-0002.md) | 建立 Node Tool Trace Middleware | done | 100% | GitHubCopilot |
| P1 | [HARN-TRC-0003](tasks/HARN/HARN-TRC-0003.md) | 建立 Execution Trace Collector | done | 100% | GitHubCopilot |
| P2 | [HARN-TRC-0004](tasks/HARN/HARN-TRC-0004.md) | 將 Trace Summary 掛入 Finalize 輸出 | done | 100% | GitHubCopilot |
| P1 | [HARN-EVAL-0001](tasks/HARN/HARN-EVAL-0001.md) | 建立 Workflow Path Taxonomy | open | 0% | GitHubCopilot |
| P2 | [HARN-EVAL-0002](tasks/HARN/HARN-EVAL-0002.md) | 建立 Workflow Baseline Fixture Pack | open | 0% | GitHubCopilot |
| P2 | [HARN-EVAL-0003](tasks/HARN/HARN-EVAL-0003.md) | 建立 Path Drift Comparator | open | 0% | GitHubCopilot |
| P1 | [HARN-MET-0001](tasks/HARN/HARN-MET-0001.md) | 建立 Turn Artifact History Query | open | 0% | GitHubCopilot |
| P2 | [HARN-MET-0002](tasks/HARN/HARN-MET-0002.md) | 建立 Harness Metrics Accumulator | open | 0% | GitHubCopilot |
| P2 | [HARN-MET-0003](tasks/HARN/HARN-MET-0003.md) | 擴充 Harness Health Report | open | 0% | GitHubCopilot |
| P1 | [HARN-GOV-0001](tasks/HARN/HARN-GOV-0001.md) | 建立 Harness Capability Boundary Matrix | open | 0% | GitHubCopilot |
| P1 | [HARN-GOV-0002](tasks/HARN/HARN-GOV-0002.md) | 更新 Agent Collaboration 強制規則入口 | open | 0% | GitHubCopilot |
| P2 | [HARN-GOV-0003](tasks/HARN/HARN-GOV-0003.md) | 更新 Task Card Template 的 Harness 欄位 | done | 100% | GitHubCopilot |
| P0 | [HARN-PILOT-0001](tasks/HARN/HARN-PILOT-0001.md) | 執行 Doc-only Pilot | done | 100% | GitHubCopilot |
| P1 | [HARN-PILOT-0002](tasks/HARN/HARN-PILOT-0002.md) | 執行 Tooling-code Pilot | done | 100% | GitHubCopilot |
| P2 | [HARN-PILOT-0003](tasks/HARN/HARN-PILOT-0003.md) | 執行 UI-QA Pilot | open | 0% | GitHubCopilot |

### HARN 審核摘要（2026-05-04）

- 全 HARN 任務卡盤點：34 張；done 25 張、open 9 張、in-progress 0 張。
- 34 張 HARN 任務卡皆已回寫 `## 審核結果（2026-05-04）`，內容包含審核結論、驗證證據與需修改事項。
- 已達成鏈：`HARN-ARCH-*`、`HARN-LOG-*`、`HARN-FIX-0001`、`HARN-UI-0001`、`HARN-GOV-0003`、`HARN-ART-0001/0002/0003/0004`、`HARN-DEMO-0003`、`HARN-HDO-0001/0002/0003/0004`、`HARN-TRC-0001/0002/0003/0004`。
- 未達成主鏈：`HARN-EVAL-*`、`HARN-MET-*`、`HARN-GOV-0001/0002`、`HARN-PILOT-0003` 仍為 open；artifact schema、validator CLI、storage policy helper、finalize default path、handoff task scope check、execution trace schema/middleware/collector/finalize attachment 已落地，後續鏈可開始重用這條 gate。
- 下一個應優先落地的根卡：`HARN-EVAL-0001`；TRC chain 已完成，下一步可建立 workflow path taxonomy。

## 依賴維護原則

- 依賴的單一真相是任務卡本身與對應 shard；docs/ui-quality-todo.json 只作為生成用 aggregate manifest。
- 本檔只保留總覽，不再複製過長的依賴敘事。
- 若新增 blocker 或前後置關係，請同步更新任務卡與 manifest。

## 更新流程

1. 更新任務卡 frontmatter 與 notes。
2. 更新對應 task shard，必要時執行
`node tools_node/build-ui-task-manifest.js` 重建 aggregate manifest.
3. 更新本表狀態。
4. 若要正式 commit，確認 commit message 已帶任務卡號與 Agent 標籤。
5. 若是 bug commit，確認 message 也寫了系統代碼、問題描述與修改描述。

## 鎖卡最小欄位

- `status: in-progress`
- `started_at: <RFC3339>`
- `started_by_agent: AgentX`
- `notes` 第一筆寫開始時間、目前處理範圍與是否有 blocker

## 生活場景美術第一批（PM 2026-12-02）

- 六張場景背景圖共用單一 Draft PR #2971（CI 執行中），均為 1280×720、RGB 不透明、無人臉與文字，下方三分之一低細節留白，風格參照 `assets/resources/life/mkt/blacksmith/mkt_smithy_sample_0001.png`。
- [PROG-2-10501](tasks/PROG/PROG-2-10501.md)：街坊大街 `mkt_street`
- [PROG-2-10502](tasks/PROG/PROG-2-10502.md)：酒館 `mkt_tavern`
- [PROG-2-10503](tasks/PROG/PROG-2-10503.md)：鐵匠鋪 `mkt_smithy`
- [PROG-2-10504](tasks/PROG/PROG-2-10504.md)：學府 `edu_academy`
- [PROG-2-10505](tasks/PROG/PROG-2-10505.md)：渡口碼頭 `out_ferry`
- [PROG-2-10506](tasks/PROG/PROG-2-10506.md)：論道茶館 `mkt_teahouse`

## 生活場景美術第二批（PM 2026-12-02）

- 同規格六張共用單一 Draft PR #2973（CI 執行中）；PM 已裁定城門使用既有 `mil_city`、市集使用既有 `mkt_grocery`，不新增場景。PR 說明需揭露 catalog 名稱與畫面表現差異。
- [PROG-2-10509](tasks/PROG/PROG-2-10509.md)：點將台 `gov_dais`
- [PROG-2-10510](tasks/PROG/PROG-2-10510.md)：農地 `out_farm`
- [PROG-2-10511](tasks/PROG/PROG-2-10511.md)：兵營 `mil_barracks`
- [PROG-2-10512](tasks/PROG/PROG-2-10512.md)：驛站 `mkt_post`（子活動：`mkt_horse`）
- [PROG-2-10513](tasks/PROG/PROG-2-10513.md)：城門 `mil_city`（畫城門入口與城牆）
- [PROG-2-10514](tasks/PROG/PROG-2-10514.md)：戶外市集 `mkt_grocery`（畫戶外攤列）

## 第六批生活場景背景圖（2026-12-02）

- [PROG-2-10548](tasks/PROG/PROG-2-10548.md)：官署 `gov_office`。
- [PROG-2-10549](tasks/PROG/PROG-2-10549.md)：錢莊 `mkt_bank`。
- [PROG-2-10550](tasks/PROG/PROG-2-10550.md)：馬市 `mkt_horse`。
- [PROG-2-10551](tasks/PROG/PROG-2-10551.md)：棋館 `edu_chess`。
- [PROG-2-10552](tasks/PROG/PROG-2-10552.md)：竹林 `out_bamboo`。
- [PROG-2-10553](tasks/PROG/PROG-2-10553.md)：山洞 `mtn_cave`。
- 六張同批交付一個 Draft PR；只含六張 PNG、各自 `.meta`、共用 `scenes.meta` 與 catalog 更新。

## 第七批生活場景背景圖（2026-12-02）

- [PROG-2-10570](tasks/PROG/PROG-2-10570.md)：官署計略室 `gov_strategy`。
- [PROG-2-10571](tasks/PROG/PROG-2-10571.md)：府庫 `gov_vault`。
- [PROG-2-10572](tasks/PROG/PROG-2-10572.md)：馬廄 `gov_stable`。
- [PROG-2-10573](tasks/PROG/PROG-2-10573.md)：監牢 `gov_prison`。
- [PROG-2-10574](tasks/PROG/PROG-2-10574.md)：典當行 `mkt_pawn`。
- [PROG-2-10575](tasks/PROG/PROG-2-10575.md)：胭脂鋪 `mkt_rouge`。

## 生活圈店鋪建築缺件第八批（PM 2026-12-04）

- [PROG-2-10713](tasks/PROG/PROG-2-10713.md)：客棧、戲樓、茶樓、飾品鋪、商行、錢莊、雜貨鋪、醫館、胭脂鋪、書坊、馬市建築；附 24 店錯落配置及點擊範圍、店門行走點。

## 棋藝場景圖

| 任務 | 工作 | PR | 狀態 |
|---|---|---|---|
| [PROG-2-10773](tasks/PROG/PROG-2-10773.md) | chess_art v2 單圖 | #3160 草稿審核 | in-review |

## 王異高品質四件組立繪

| 任務 | 工作 | PR | 狀態 |
|---|---|---|---|
| [PROG-2-10820](tasks/PROG/PROG-2-10820.md) | 靜態、戰鬥、半身與大頭四件組；版本命名待 PM 裁定 | — | in-progress |
## 小喬四件組正式入庫（PM 2026-12-07）

- [PROG-2-10993](tasks/PROG/PROG-2-10993.md)：獨立美術入庫卡，關聯 #3251／PROG-2-10911；四張圖與 catalog 另開角色 art draft PR。
