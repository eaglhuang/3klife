# P0 ATM Bug / Optimization Backlog

- Every ATM Captain / framework agent must check and update `C:/Users/User/3KLife/docs/ai_atomic_framework/ATM_BUG_OPTIMIZATION_BACKLOG.md` when encountering ATM bugs, confusing workflow, governance drift, validator gaps, runner-sync friction, or process optimizations.
- Record each issue with: encountered problem, reproduce / detect, impact, possible optimization, and related task / commit.
- Do not rely on chat memory for ATM workflow defects. If it can affect future agents, put it in the backlog.

<!-- doc_id: doc_index_0012 -->

# Keep Consensus 摘要

> 本檔是 `docs/keep.md (doc_index_0011)` 的精簡入口。每次開始工作先讀這份；若涉及規則、架構、資料流、fallback、人物敘事或跨 repo 邊界，再回讀 `docs/keep.md` 與對應分片。
> 更新日期：2026-05-28

## P0. Context Budget
- 2026-10-27 工作樹 context guard hard-stop 約 306k tokens，主因為大型同步 JSON、場景二進位檔與大量圖片；採 task-scoped 摘要與逐張縮圖檢視。
- 預設先讀本摘要，不整份灌入 `docs/keep.md`、大型 notes、compare board、批次圖片。
- 大檔一律優先讀 shard：`docs/keep-shards/keep-core.md`、`keep-workflow.md`、`keep-ui-arch.md`、`keep-status.md`。
- 修改分片後重建索引：`node tools_node/shard-manager.js rebuild-index docs/keep-shards`
- 本摘要只做導流與高風險提醒；正文規則放 `docs/keep-shards/*.md`，不要把 shard 內容複製成第三份主文。
- 跨 repo 工作前先查 `docs/keep.registry.md`（各 repo 的 keep 入口與記憶目錄登錄表）。

## §1. Repo 邊界
- `3KLife`：Cocos 主遊戲 repo，負責前端、互動、UI、規格、資料工具鏈。
- `3klife-npc-brain`：NPC Brain 獨立服務 repo，負責人物知識、關係、證據、scene-director、對話與檢索。
- `AI-Atomic-Framework`：ATM 治理框架 repo，不是遊戲主內容真相來源。
- `AI-learning-notes`：對外筆記與知識整理 repo，不是 runtime 真相來源。

## §2. Pre-flight
- 全程使用繁體中文與台灣慣用術語。
- 先讀本摘要；若本輪會改共識，必讀 `docs/keep.md`。
- 先判斷工作屬於哪個 repo，再讀對應 keep 與執行對應命令。
- 新決策要補回 keep；規格異動要回寫母規格與索引。

## §3. 資料與敘事原則
- 人物、關係、角度、證據、條件、台詞、用字不得為單一人物或 demo case 寫死。
- fallback 不是敘事腦；資料不足時可回空字串、`無資料` 或 unavailable，不可用模板句、萬用句、舊 stock phrase 硬補。
- 原文太短時，先補上下文並抽 `人 / 事 / 時 / 地 / 物 / 情感` 種子，再交給 renderer / LLM。
- 遊戲平衡靠公式層實現，不直接扭曲基礎史實屬性。

## §4. Scene 責任區分
- Scene 的正式責任區分與 A/B/C 角色分工，收在 `docs/keep-shards/keep-core.md` 的 `§2 Pre-flight`；本摘要只保留索引提醒，不重複維護全文。

## §5. 工具與安全
- `get_changed_files` 禁用；改用 `git status --short`。
- 修改文字檔維持 UTF-8 without BOM；必要時跑編碼檢查工具。
- 大圖檢視遵守 thumbnail-first：`125 -> 250 -> 500`。

## §6. Cocos / UI 工作流
- Editor 入口：`http://localhost:7456`
- 不手改 `library/`、`temp/`、`profiles/`
- `assets/scripts/` 禁用裸 `console.log`，一律使用 `UCUFLogger`
- Fail-fast：開發期 / Preview / QA 遇核心元件、節點、spec、資產缺失時優先 `throw` 或 `Error log`

## §7. 任務卡協作
- 拿卡先鎖卡：
  - `node tools_node/task-lock.js check <task-id>`
  - `node tools_node/task-lock.js lock <task-id> <agent>`
- 同步更新任務卡 frontmatter：`status`、`started_at`、`started_by_agent`
- 收工解鎖：`node tools_node/task-lock.js unlock <task-id> <agent>`

## §8. UI 契約
- 三層 JSON：`layouts / skins / screens`
- Design Token 引用制；禁止 hex 硬編碼
- 所有 screen spec / task card 必須附 `Component Sizing Table`
- 正式 runtime 資產與 `artifacts/ui-library/` 候選素材分層管理

## §9. 影像檢視守則
- `view_image` 預設先看 `125px` 縮圖，不足才升 `250px`、`500px`
- Browser / Editor / compare board 截圖先裁主區域，再套同樣放大流程
- 只有使用者明確允許時，才看 `>500px` 原圖

## §10. 近期下游共識
- 人物頁仍維持 `將 / 屬 / 命 / 技 / 寶 / 兵` 六頁結構。
- `StoryDock` 正式落在 `命 / Bloodline` 頁，不再固定掛在 `將` 頁。
- Battle 與 UI 維持 Interface-first Bridge：`battle/` 不直接引用 `ui/` 具體元件。

## §11. UI Skeleton 量產入口
- 詳細規則見 `docs/keep-shards/keep-ui-arch.md` §11；本摘要只保留入口，不複製 scaffold 流程。

## §12. Proof Mapping Contract
- 詳細規則見 `docs/keep-shards/keep-ui-arch.md` §12；本摘要只保留入口，不複製 proof / mapping contract。

## §13. AI 角色與工作模式索引
- §13.1 Subagent Token Rule → `docs/keep-shards/keep-workflow.md` §13.1
- §13.2 Project Captain Mode → `docs/keep-shards/keep-workflow.md` §13.2；觸發：隊長 / 領導者 / 指揮AI / Captain / 派工
- §13.3 Publishing Director Mode → `docs/keep-shards/keep-workflow.md` §13.3；觸發：寫文章 / 技術文章 / 部落格 / 英文版 / 預覽 / 出版
- §13.4 Role Skill Model → `docs/keep-shards/keep-workflow.md` §13.4；本機人類召喚入口：`C:\Users\User\.codex\skills\ai-role-router\SKILL.md`

## §14. 共用 base 框架（PROG-2-9200）
- 原則：同本質系統一律共用 base，玩法只做包裝與差異 JSON，不准各寫一套；至少六套：**買賣商店、物品庫存、任務、獎勵、技能、劇情（演出）**，之後會增加。入口：`docs/遊戲規格文件/系統規格書/共用框架總綱規格書.md (doc_spec_1182)`。
- 硬規則（總綱第 5 章「共通網路協定層」）：重要數值與結果（貨幣、庫存、獎勵、任務結算、技能等級、劇情旗標）與存檔，一律走共用 API；單機由「本機伺服器 adapter」實作，日後只換網路 adapter；玩法與 UI 不准直接改數值或寫存檔（`check-api-bypass` 檢查）。
- 六份系統規格書：商店 doc_spec_1183、庫存 doc_spec_1184、任務 doc_spec_1185、獎勵 doc_spec_1186、技能 doc_spec_1187、劇情（演出）doc_spec_1188；各書第 11 章為伺服器 API。
- 新增框架判準：兩處以上出現類似功能就提案（總綱第 3 章、第 11 章候選）。實作卡第一張一律是 API 層（總綱第 9 章）。
- 11/21 裁決落地（PROG-2-9218）：人員占用升格為**第 7 個共用框架**（doc_spec_1248，互斥矩陣與 E33x）；轉蛋抽獎改走 RWD（硬保底加軟保底、每池機率鈕，1186 §12）；**金＝國家、銀兩＝家族、糧食改稱糧草**（貨幣與資源總規格書 doc_spec_1247）；總綱第 13 章為框架實作卡切分。
- 雙向索引：`docs/cross-ref/cross-ref-specs.md`「共用 base 框架」節（規格↔規格）、`docs/cross-ref/cross-ref-code.md` B-2（框架↔程式檔）。
- 一年循環 MVP（PROG-2-9213）：總綱第 12 章（`共用框架總綱規格書-shards/shard-e.md`）切出「玩滿第 1 年＋第 2 年學府」最小框架子集與重排實作卡清單，商店與季結算管線延後；執行細節題已分流為企劃建議自決。學府人源缺口方案與待決題 Q13 見 `學府修業畫面與接線設計-shards/shard-g.md`（第 12 章）。

## §15. 一年循環開場與首子（PROG-2-9212）
- 開場順序：開場信 → 六名將 → 宿命轉蛋 → 14 歲少年名將三選一 → 進大廳 → 首戰教學 → 首子流程（系統安排成婚、結緣、產子、取名綽號、出生禮 3 選 1、哺育）→ 貂蟬結緣為「第二子」教學。入口 `docs/遊戲規格文件/系統規格書/首子誕生與少年名將開場流程規格書.md (doc_spec_1233)`。
- 成長節點以 11/20 裁決為準：1 歲抓周、5 歲開蒙、10 歲歷練、15 歲入學；基礎流速全體一致（每季 +0.25 歲），加速只靠催長且只作用於單一孩子；待產 2 季；學府取代舊培育（doc_spec_0260 已標記）。舊文「5 歲抓周、12 歲入學、待產 3/4 季、首子加速、4 歲幼苗」皆已加「依 11/20 裁決修訂」註記，遇到以註記為準。

## §16. 家族、子嗣、配偶、教官與學府（PROG-2-9224，依 11/21 裁決）
- 總綱：`docs/遊戲規格文件/系統規格書/家族子嗣與血統總規格書.md (doc_spec_1241)`。配偶多位、可上場（進名冊）；待產 2 季、哺乳期不可出征但可當太守；子嗣約 6～12；繼承＝（11/28 選項二已改）傳承儀式，不再有親生遺傳；主角不死；分家、外嫁；義子三來源（劇情來投、招賢館、歷史名將義子，不放轉蛋）；家臣子嗣不入家譜、忠誠低會離開。
- 學府：人源只收自家子嗣（親生、義子、家臣子嗣），入學是加分選項、時間流速人人相同；教官就是武將（舊式教官卡不設；11/21 下午另設支援卡，見本節末追加），指派走 OCC `mentorAssign`；修業有選課、隨機事件、同窗、三學府風格，壓力高會生病逃學但一定能結業。入口 `docs/遊戲規格文件/系統規格書/學府修業畫面與接線設計.md (doc_spec_1179)` 第 13、14 章。教官卡相關舊規格已加「依 11/21 裁決修訂」註記。
- 11/28 定案（PROG-2-10283，依使用者定案選項二）：家族傳承規格 `docs/遊戲規格文件/系統規格書/家族傳承雙層規格書.md (doc_spec_1495)`：廢除親生遺傳，每個孩子（親生或義子）一生一次傳承儀式，拜兩位傳承者（不分性別、不必夫妻）、帶到祖代；選傳承者之姓定世家；夫妻傳承者加成並解鎖家傳因子；生子不再限配偶；領養與傳承分開；傳承深度（Winning Post 式）：戰績決定金杯銀杯因子、流派、同源強化、相性表、隔代覺醒。血統繼承三項（§16）以此為準。
- 11/21 晚追加（PROG-2-9250）：**武將私塾（補習班）**規格 doc_spec_1280：在世武將下班開班、一期一季 6 堂、5 歲開蒙後可上幼幼班；與學府、支援卡（教學投影）是不同體系不可混用；友誼分數＝即時推算 prior（同門、同窗、陣營、血緣、性格相性、共同經歷、史實）＋稀疏偏移量，AI–AI 不存、只存與我方接觸者；OCC 新增 tutorTeach／tutorLearn（優先序最低，出征與入學時讓位）；待決 Q-T1～10 見該書第 15 章。
- 12/09 學府／傳承規格同步（specsync）：#3561 主畫面改版（五課程卡教官站位、彩圈爆發）、#3603 彩圈提早（現身率 75%、好感增量 40、冷卻 6 回合）、#3622 期中門檻 500、#3580 評級 RatingScore（S≥430／A≥400／B≥250）、#3589／#3627 結業藍紅綠因子、#3575 天賦覺醒、#3605／出生開蒙接線 家學奧義、#3615／#3646 機遇習得、#3616／#3637 出遊與療養（療養先算休息）、#3617 雷達圖、#3613 羊皮紙主題、#3570 支援卡曲線、#3566 阿米導覽。各規格書有「12/09 更新」小節：`學府培育心情季事件與期中達標規格書.md (doc_spec_1570)` §7、`學府培育畢業評級模型與三份成績單定型規格書.md (doc_spec_1150)`、`學府精力消耗失敗率分段模型與教官同格協同規格書.md (doc_spec_1133)`、`學府支援卡與教官池規格書.md (doc_spec_1264)` shard-b、`學府修業畫面與接線設計.md (doc_spec_1179)` shard-c、`家族傳承雙層規格書.md (doc_spec_1495)` §4A.5、`學府P2機制數值草稿_1207.md` tail。逐 PR 實作狀態總表（已合併／草稿待截圖／未做）見 `學府培育機制拆解_賽馬娘對照.md (doc_spec_1595)` §7。
- 12/09 下午學府培育使用者裁定（rulingsync）：結業因子 3 星以上才進傳承池（15／30／50%，傳承掉 1 星、上限 6（12/12 使用者本人確認）、綠因子不傳、家學不佔格）、女神祈禱每年演完整版且先祈禱再算評級、彩圈五維都能出（6 回合前至少 1 次、整局 6～10 次）、期中未達標不補考改扣結業固定分、學制兩年×36 回合、支援卡來源＝轉蛋池＋借好友武將、學識點買戰法與升學堂、外出隨機相遇四去處（市場／茶館／山丘／庭園）、教官結業留「師恩」、台詞庫 ≥500 句走中台。彙整檔 `學府培育12-09裁定彙整.md (doc_spec_1599)`，各規格書（doc_spec_1150／1570／1264 shard-b／1495 shard-b §4B）有「12/09 使用者裁定」小節。

- 12/10 學府女神祈禱規格書（specfinish）：`學府女神祈禱年度過渡爆發規格書.md (doc_spec_1607)`，對齊 12/09 裁定（每年都演含結業年、先祈禱再評級、壓縮 450 以上 ×0.8／400 以上 ×0.9、整年累計 yearTrainByStat／yearRingByStat）；夏訓規格 `學府夏訓避暑講學規格書.md (doc_spec_1597)` 已對照 master JSON 無需改。
## §17. 雲端伺服器架構（PROG-2-11639，12/11 定案）
- 架構：Cloudflare Workers（無狀態入口）＋每位玩家一個 Durable Object `PlayerAuthority`（內建 SQLite）＋D1（跨玩家）；NPC Brain 留在 Render，只在台詞快取 miss 時被喚醒。總綱 `docs/遊戲規格文件/系統規格書/雲端伺服器架構總綱規格書.md (doc_spec_1608)`。
- 硬規則：網路不在玩家操作路徑上；`api.mode=hybrid` 擴充為「玩法命令永遠本機即時回應，遠端只做 A 級命令、存檔對帳與事後重演」（回寫 doc_spec_1182 5.8）；同步改為上傳命令、伺服器用 `shared/` 規則重演，命令記 `seedRef`、`configVer`（doc_spec_1609）。
- 防作弊與金流：拿掉客戶端 HMAC 金鑰改 JWT；A 級（付費貨幣、正式轉蛋、購買帳本）只有伺服器能寫；Web 第一階段接綠界、以伺服器回呼為準（doc_spec_1610）。
- 排行：戰鬥須決定性（三處 Math.random 退路要拿掉）；單機「諸侯武將風雲」離線結算、全球排行榜走伺服器重演（doc_spec_1611）。台詞全球快取：鍵＝所有變因、記憶改封閉標籤、Worker 配額（doc_spec_1612）。
- 實作層規格（PROG-2-11660，12/11）：待決題建議方案 doc_spec_1613（待使用者確認）、API 端點與命令封包 doc_spec_1614、資料表 doc_spec_1615、部署與免費額度成本 doc_spec_1616、模組拆分與開發卡 doc_spec_1617；開發卡 PROG-2-11661～11677（依賴見 doc_spec_1617 第 5 章）。
- 12/11 Q-SRV-04 已裁決並回寫（PROG-2-11679）：E005＝SCHEMA_TOO_OLD、雜湊不符用 E011；GCH-14 只管本機抽，正式轉蛋只能連網；名將挑戰賽三階段路線；諸侯出兵門檻 0.75（暫定）、14 國。
- 抗轟炸（PROG-2-11679，12/11）：`docs/遊戲規格文件/系統規格書/雲端伺服器抗轟炸與連續請求防護規格書.md (doc_spec_1618)`（SRV-10）。被擋一律 429＋E008＋Retry-After；伺服器記 notBefore，未到就拒絕且加重，秒數指數加長並以伺服器亂數錯開；金流一人一筆、冪等先行、沒驗證不發貨；LLM 同鍵只生成一次、全域併發與預算硬停。
- 雙向索引：`docs/cross-ref/cross-ref-specs.md`「雲端伺服器架構（SRV）」節。12/12 使用者本人定案：Web 也離線優先（分兩步，A 級仍線上限定）、錯誤碼 E700～E799（E790～E799 帳號與憑證）；綠界由使用者書面詢問，回覆前 Web 不上金流（PROG-2-11694）。M1 卡：PROG-2-11861 ruleVer、PROG-2-11661 台詞快取鍵、PROG-2-11862 付費前綁定帳號。
- 12/12 規格補齊（PROG-2-12010）：M1 帳號與 A 級、M2 B 級只記錄加上限（先記錄後強制）、M3 重演與全球榜；重演實測戰鬥 14ms 超過免費 10ms，免費版不重演戰鬥（doc_spec_1616 §6.5）；新增災難復原 doc_spec_1619、隱私與帳號刪除 doc_spec_1620、測試規格 doc_spec_1621（每張卡必過測試）。

## §M. keep-memory 記憶索引
> 事實粒度記憶筆記層（沉澱層）。契約見 `docs/keep-memory/README.md (doc_index_keep_memory)`；本段由 memory-manager rebuild-index 維護，預算 30 行。
<!-- keep-memory-index:start -->
- [gotcha-atm-claim-session-traps](docs/keep-memory/gotcha_atm-claim-session-traps.md) — claim/session 三陷阱——auto-intent 誤判、role-provider 空段解析、session 過期要重 claim
- [gotcha-atm-close-sequence](docs/keep-memory/gotcha_atm-close-sequence.md) — ATM 任務收口標準序——每步的失敗只會在下一步爆，跳步等於延後踩雷
- [gotcha-atm-skill-template-sync](docs/keep-memory/gotcha_atm-skill-template-sync.md) — 改 .agents/skills/ 安裝副本必查 templates/skills/ 源頭模板，否則重裝洗掉修改
- [gotcha-atm-two-captain-close-storm](docs/keep-memory/gotcha_atm-two-captain-close-storm.md) — 雙隊長高頻並行下 close 收斂戰術——auto-evidence 原子收口、安靜窗衝刺、失敗回滾會吞證據
- [gotcha-atm-two-captain-concurrency](docs/keep-memory/gotcha_atm-two-captain-concurrency.md) — 雙隊長同工作樹並行——lease TTL、對方 staged 檔、repair-claim diagnose-first 三守則
- [status-atm-plan41-0407-close-wait](docs/keep-memory/status_atm-plan41-0407-close-wait.md) — ATM-GOV-0407 formal close 仍在等 0406 正式 closed；Cursor 隊長不得搶先 taskflow close
- [status-atm-plan41-common-frozen-publication](docs/keep-memory/status_atm-plan41-common-frozen-publication.md) — Plan 4.1 0406/0407 唯一一次共同 frozen publication 已從封印 source ff37dccd 完成；尚未 close／push
- [gotcha-atm-plan41-acc3-product-proof-window](docs/keep-memory/gotcha_atm-plan41-acc3-product-proof-window.md) — Plan 4.1 ACC-3 只算單一封印 product-proof window 的 commandRun 區間聯集，禁止跨歷史 burst 累加分母或把命令間空白當工作
- [gotcha-planning-root-authority-resolution](docs/keep-memory/gotcha_planning-root-authority-resolution.md) — Planning root 解析應以 series-registry 存在且包含 active series 為準，多候選 fail-closed
<!-- keep-memory-index:end -->
- 11/21 下午追加（PROG-2-9230）：**恢復教官池與支援卡**（連線卡，學府修業專用、不出征、三類：歷史名師名士／武將特別版／紅顏教官，是「教學投影」可與本人並存），教官武將照舊且不給屬性加成；等級＋傳承（重複卡突破 0～4 次，滿了轉學分）、效果欄、到場與促膝論道、57 段連續事件、點撥、師門 6 席與師承組合；轉蛋改四池（名將、紅顏、宿命、教官，教官池貨幣連線券與靈玉、不收銀兩，價格待使用者）。入口 `docs/遊戲規格文件/系統規格書/學府支援卡與教官池規格書.md (doc_spec_1264)`；全遊戲文案語氣指南在其第 3 章（現代口語講古代典故、頭盔連線世界觀）。上述「教官卡退場」只指舊式教官卡。
- 11/21 晚追加（PROG-2-9231）：**世界觀與故事總綱**定案為「AI 武將覺醒」（暫名《三國人生：史境 Online》）：2087 年史境公司頭盔、AI 武將吃全人類網路資料所以有現代梗、主角是不死不老的訪客帳號（登出重連）、全體共用一座史境時鐘、AI 子嗣繼承口頭禪；三條主線鉤子（公司祕密、武將越來越像人、天命之人＝AI 許願池）；開場信是使用者原稿，一律不覆蓋，衝突並列待決。規格見 `docs/遊戲規格文件/系統規格書/世界觀與故事總綱規格書.md (doc_spec_1273)`。
- 12/12 生活技能專屬玩法（PROG-2-12013）：52 項技能每項一套專屬玩法、圖案要跟技能有關；框架在 core/life/skillplay（登錄表 skillId 對應），企劃表 doc_spec_1634、缺圖清單 doc_spec_1635；已實作泡茶、打鐵、釣魚、射箭、棋藝、烹飪。
