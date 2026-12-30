<!-- doc_id: doc_spec_1612 -->
# NPC 台詞中台全球快取鍵與配額規格書（SRV-04）

> 版本：v0.2（2026-12-16，PROG-2-12345：Q-SRV-41 定案，全域每日生成上限 500、每人每日 30）；v0.1（2026-12-11，PROG-2-11639）
> 上游：`docs/遊戲規格文件/系統規格書/雲端伺服器架構總綱規格書.md (doc_spec_1608)`（SRV-00）；`docs/遊戲規格文件/系統規格書/命令上傳與伺服器重演同步協定規格書.md (doc_spec_1609)`（SRV-01）第 7 章內容下行。
> 跨 repo：全球台詞庫 `dialogue_library` 與生成流程在 `3klife-npc-brain`（keep.summary §1 repo 邊界）。本書定義規則與介面；npc-brain 端的程式修改須在該 repo 開卡，並回報本書。
> 原則來源：2026-12-11 使用者說明「同一位武將在所有變因完全相同時直接取用全球快取，任何一個變因不同就重新由 LLM 產生」。

---

## 1. 原則

1. **快取鍵＝所有會影響台詞的變因。** LLM 看得到的東西，鍵裡就要有；prompt 只能從鍵組出來。
2. **每個變因都是封閉的有限選項。** 這樣全球總花費的上限＝「走得到的鍵數 × 每鍵呼叫次數」，跟玩家人數無關。
3. **永遠不在點擊時等 LLM。** 先顯示本機台詞，背景請求，下次同情境換上新句。
4. **個人內容不進全球庫。** 記憶、玩家名、稱謂不以原文進入共用句。

Unity 對照：像 Addressables 的 bundle hash，任何會改變輸出的輸入沒算進 hash，就會讀到舊快取。

---

## 2. 現況缺口（2026-12-11 盤點）

| 項目 | 現況 | 問題 |
|---|---|---|
| 伺服器快取鍵（npc-brain `dialogue_library` 的分桶） | 8 個變因：武將、性格、心情、關係分段、世界階段、互動類型、場景、情境標籤；對象是武將時加對象 id；不含玩家 id；每鍵存 5 句，滿 5 句才供應 | 缺下列變因 |
| 送進 LLM 但不在鍵裡的變因 | 記憶內容 `memoryContext`、玩家選的關鍵詞 `selectedKeywordKeys`、語氣模式 `toneMode`、說話情境模式 `speechContextMode`、字數上限 `maxChars`、模型設定 `llmModelPreset` | 兩位玩家只差在記憶或關鍵詞時，伺服器判定「變因全同」，把帶 A 玩家記憶的句子給 B 玩家 |
| 客戶端算鍵（`core/dialogue/DialogueRequester.ts`） | 另外用了自稱（依性別與年齡） | 自稱沒送到伺服器；同一位武將 5 歲和 30 歲共用同一句 |
| 公開試玩版（`core/services/NpcBrainEndpoint.ts`） | github.io 上回傳空位址，完全不呼叫中台；玩家看到的是本機約 25MB 預寫台詞庫 | 目前沒有線上外洩，但一開放就會發生 |
| 公開示範模式授權 | 只看 `Origin`／`Referer` 標頭放行，沒有每位玩家配額 | 標頭在瀏覽器以外可偽造；無用量上限 |
| 逾時 | 伺服器與客戶端都 6 秒、無串流 | 點擊時等待會卡畫面 |
| 審核 | 只有禁忌詞檢查 | 共用句會被所有玩家看到 |

---

## 3. 快取鍵定義

```ts
interface DialogueCacheKey {
  generalId: string;
  personality: string;
  mood: MoodBucket;            // 10 種
  relationBucket: RelBucket;   // 5 段
  worldPhase: PhaseBucket;     // 4 種
  interactionType: string;
  scene: string;
  contextTag: ContextTag;      // 封閉列舉，不可自由文字
  targetId?: string;           // 對象是武將時
  selfPronounBucket: string;   // 新增：依性別與年齡分段的自稱
  memoryTags: MemoryTag[];     // 新增：封閉記憶標籤，排序後入鍵
  keywordKeys: string[];       // 新增：玩家選的關鍵詞（封閉列舉），排序後入鍵
  toneMode: string;            // 新增
  speechContextMode: string;   // 新增
  maxCharsBucket: number;      // 新增：字數上限分段（例：20／40／80）
  modelPreset: string;         // 新增
  promptVer: string;           // 新增：prompt 模板版本，改模板即換鍵
}
```

- 鍵的雜湊由客戶端與伺服器用同一份 `shared/` 函式計算。
- **本 repo 端已落地（2026-12-12，PROG-2-11661）**：`assets/scripts/shared/dialogue/DialogueKey.ts`。
  - 鍵**直接從送往中台的請求本體推導**（`dialogueCacheKeyOf(request)`），不再另外手列欄位；請求多一個欄位，鍵就跟著變。
  - 除上表外另入鍵：`locale`（語系不同不可共用）、`gender`、`age`（年齡先收成段代表值 12／30／65 再送，等同自稱分段）、`contextKey`、`interaction` 全部欄位（含 `eventId`、`targetId`、`targetName`）。`promptVer` 暫以請求的 `schemaVersion` 表示。
  - 字數上限先收成 20／40／80／160 再送；省略的 `toneMode`、`locale`、`speechContextMode`、`llmModelPreset`、`maxChars` 以 `DIALOGUE_REQUEST_DEFAULTS` 補值（客戶端送出時用同一份）。
  - `saveId`、`memoryContext` 為個人內容：有值時鍵標 `scope: personal`，只放雜湊 `personalRef`，不含原文；personal 鍵的台詞只能留在本機或玩家 DO，不得進全球庫。
  - `memoryTags` 欄位已預留，記憶改封閉標籤前一律為空（第 4 章第 2 點，後續卡）。
  - 測試 `tests/DialogueKeyCoverage.test.ts`：`NpcDialogueRequest` 新增欄位未在 `DIALOGUE_REQUEST_FIELD_COVERAGE` 分類即型別檢查失敗；任一 LLM 輸入改變而鍵不變即失敗。npc-brain 端的對應改動另由 `3klife-npc-brain` repo 開卡（SRV-09 第 5 章）。
- 驗收測試：送進 LLM 的每一個欄位都必須能從 `DialogueCacheKey` 推導；測試列出 prompt builder 的所有輸入，任何一個不在鍵裡即失敗。

---

## 4. 控制鍵數：情境宣告變因

變因越多命中越低，必須把鍵的總數關起來。現在每位武將單一場景就有約 9,800 種鍵（10 心情 × 5 關係 × 4 世界階段 × 49 情境），每鍵還要先打 5 次 LLM 才開始重用。

規則：

1. **每個情境宣告哪些變因有影響，其餘一律歸零。** 例：「頭像被點擊」可能只看心情與關係，鍵數從近萬降到 50。宣告表放配表 `dialogue.contextVariables`，隨 `configVer` 版本化。
2. **記憶不放原文**，改成封閉記憶標籤（例：救命之恩、結拜、曾背叛）。標籤本身不含私人內容，可以全球共用。原文記憶只用於玩家 DO 內的個人專屬台詞（第 7 章）。
3. **玩家名、稱謂、物品名用插槽**：生成時留空，顯示時套入。例：`{player_title}，這把{item}你收著。`
4. **年齡與性別收成自稱分段**放進鍵。
5. **一次 LLM 呼叫產 5 句**，鍵有 1 句就開始供應（取代「滿 5 句才供應」）。
6. **開服前只對實際遊玩紀錄走得到的鍵批次預生成**，不窮舉。

---

## 5. 請求路徑、配額與預算

```text
客戶端（點擊時）→ 先顯示本機台詞（零等待）
           ↘ 背景：Worker（驗 JWT）
                 → 玩家 DO 計每日配額
                 → 全球快取（Cache API／KV 熱門句、D1 索引）命中 → 回傳，下次同情境換上
                 → miss 且未超全域每日預算 → 喚醒 Render（npc-brain）生成
                 → 生成結果由 Worker 決定能否入全球庫（第 6 章）
```

- 公開示範模式不再只憑 `Origin` 放行，一律走 Worker 驗證。
- 每位玩家每日配額、全域每日預算上限放營運配表（Q-SRV-41）。超過就只回快取或本機台詞（`E771`／`E772`）。
- **初值（Q-SRV-41，2026-12-15 定案）**：全域每日生成上限 **500** 次（原暫定 2000）、每位玩家每日 **30** 次；程式預設值在 `server-cf/src/dialogue/DialogueGateway.ts` 的 `DEFAULT_DIALOGUE_POLICY`。「次」指一次未命中快取而喚醒 NPC Brain 的生成，命中全球庫不扣。
- 命中時完全不碰 Render；Render 上的 SQLite 留作生成工作區。
- 延遲：進入場景時預取場景內武將最可能用到的鍵。無人遭遇過的情境，這次用最接近的本機模板，同時回報未知情境，伺服器生成後下次就有。
- 台詞包下行：熱門鍵的句子打包走 CDN（SRV-01 第 7 章），離線也能用。
- 轟炸防護（同鍵只生成一次、全域併發上限、Render 斷路器、伺服器指定冷卻）見 `docs/遊戲規格文件/系統規格書/雲端伺服器抗轟炸與連續請求防護規格書.md (doc_spec_1618)`（SRV-10）第 6 章。

---

## 6. 入庫與審核

- 生成句先只給生成它的玩家用；通過自動審核與抽樣人工審核後才公開到全球庫。
- 含插槽以外個人內容（玩家名原文、記憶原文）的句子一律不入全球庫。
- 多語：鍵不含語系；每句加翻譯欄位，批次翻譯（目前只存 zh-TW）。

---

## 7. 玩家 DO 內的個人內容

- `PlayerAuthority` 存記憶摘要與個人專屬台詞（用到記憶原文的句子），只給該玩家，不進全球庫。
- 存台詞包與策略包的版本紀錄，供 SRV-01 重演使用。

---

## 8. 例外：影響玩法的台詞維持預寫

說溜嘴與日報本來就是預寫或模板台詞；說溜嘴的防弊還依賴預寫的 i18n 鍵。**會影響玩法的台詞維持預寫，純氣氛的台詞才交給 LLM。** 符合 keep.summary §3：資料不足時回空或 unavailable，不用萬用句硬補。

---

## 9. 錯誤碼（E770～E789；2026-12-12 定案，PROG-2-11694）

| 碼 | reason | 說明 |
|---|---|---|
| E770 | `DIALOGUE_CACHE_MISS` | 全球庫沒有此鍵，已排入生成（`ok:true` 附此標記） |
| E771 | `DIALOGUE_QUOTA_EXCEEDED` | 玩家今日配額用完，只回快取或本機台詞 |
| E772 | `DIALOGUE_BUDGET_EXCEEDED` | 全域每日預算用完 |
| E773 | `DIALOGUE_KEY_INVALID` | 鍵含未宣告或非封閉的變因 |
| E774 | `DIALOGUE_PENDING_REVIEW` | 句子尚在審核，只供生成者使用 |
| E775～E789 | 保留 | — |

---

## 10. 待決題

| 編號 | 題目 | 建議 |
|---|---|---|
| Q-SRV-40 | 記憶標籤的封閉清單由誰訂？ | 企劃訂初版約 20 個，放配表 |
| Q-SRV-41 | 每位玩家每日配額與全域每日預算？ | **已定案（2026-12-15，使用者與總PM）**：全域每日 500 次（由 2000 調低）、每人每日 30 次不變；上線後依命中率與 LLM 月費再調（PROG-2-12345） |
| Q-SRV-42 | 全球庫從 Render SQLite 搬到 Cloudflare（D1＋KV）的時機？ | 隨 Worker 上線一起搬；Render 只留生成 |

---

## 11. 實作卡切分（建議）

1. 立即修（可先於伺服器上線）：快取鍵補齊變因、prompt 只從鍵組出來、加「LLM 輸入都在鍵裡」測試（npc-brain 與本 repo 各一張）。
2. 記憶改封閉標籤、插槽化、自稱分段。
3. 情境宣告變因表（配表）。
4. Worker 台詞閘道：JWT、玩家配額、全域預算、取代 Origin 放行。
5. 審核流程與全球庫入庫規則。
6. 台詞包下行與場景預取。

---

## 附錄 A. 泛用 NPC 與小孩的本機模板池 schema（PROG-2-12015）

本機預生成的模板池，放在既有台詞資料夾 `assets/resources/data/dialogue/` 底下，四語系各一檔（`zh-TW`／`zh-CN`／`en`／`ja`），結構完全相同，句數與順序一致。用來在快取 miss、離線或「沒有專屬台詞的路人」時直接取用，不經中台。

### A.1 泛用 NPC：`dialogue/npc-pool/<locale>.json`

```
{ "schema": "npc-line-pool.v1",
  "pool": { "<職業>": { "<性格>": { "<心情>": { "<場景>": ["句", ...] } } } } }
```

- 職業：street_vendor、teahouse_keeper、tavern_owner、blacksmith、herb_shop、student、patrol_soldier、gate_guard、farmer、fisher、weaver、storyteller、porter、elder、villager、innkeeper。
- 性格：cheerful、careful、sharp、shy、chatty、laidback。
- 心情：happy、normal、tired、worried。場景：greet、idle、farewell。
- 句中不含任何 `{}` 佔位符；稱呼只用「客官」「這位」「小哥」「你」等中性說法。
- 取用：依 (職業, 性格, 心情, 場景) 查陣列；查不到時依序退回同職業同性格的 normal、同職業的 cheerful、最後 villager。

### A.2 小孩：`dialogue/child-pool/<locale>.json`

```
{ "schema": "child-line-pool.v1",
  "pool": { "<年齡段>": { "<性格>": { "<父母傳承特質>": { "<場景>": ["句", ...] } } } } }
```

- 年齡段：toddler（2～5 歲）、kid（6～11 歲）、teen（12～17 歲）。
- 性格：Brave、Loyal、Wise、Playful（與學府學員性格同一套）。
- 兩位傳承師傅的特質：str、int、lea、pol、cha、luk（取孩子由兩位師傅傳承較高的那一項五維；鍵名 `父母傳承特質` 保留，程式在用）。
- 場景：greet_parent、play、proud、scolded、sleepy、ask。
- 佔位符只有兩個，程式在顯示時代入：`{parent}`＝孩子對父母的稱呼（爹／娘等），`{name}`＝孩子自己的名字（幼兒常以名字自稱）。
- 取用：同一格內不重複抽（保留最近 3 句的記憶）；特質沒有對應格時退回同年齡段同性格的任一特質。

### A.3 內容規範

白話、輕鬆、不悲劇；每句 12～30 字；不出現「AI」「系統」「遊戲」「玩家」；現代梗只能出現在主角內心 OS，不進 NPC 與小孩的台詞。量產工具：`tools_node/llm-batch/line-burn.js`（Sonnet 5.5，Message Batches）。
