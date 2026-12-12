<!-- doc_id: doc_spec_1612 -->
# NPC 台詞中台全球快取鍵與配額規格書（SRV-04）

> 版本：v0.2（2026-12-12，PROG-2-12010：依總PM 12/11 審查第 4 點與 Grok 審 #3911 的 L2，補第 5.1 節線上生成預設關閉與開啟條件、第 4 章每情境鍵數上限、第 5.2 節 Render 休眠逾時）；v0.1（2026-12-11，PROG-2-11639）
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
7. **標籤數上限**：一個鍵最多帶 `dialogue.maxTagsPerKey` 個記憶標籤（初值 2）與 2 個關鍵詞，超過時依配表優先序取前幾個。
8. **每情境鍵數上限**（Grok L2）：每個情境宣告後的理論鍵數（各變因取值數相乘 × 標籤與關鍵詞組合數）不得超過 `dialogue.maxKeysPerContext`（初值 500）。配表檢查工具在 CI 計算並擋下超限的宣告，企劃要減少變因或合併取值。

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
- 命中時完全不碰 Render；Render 上的 SQLite 留作生成工作區。
- 延遲：進入場景時預取場景內武將最可能用到的鍵。無人遭遇過的情境，這次用最接近的本機模板，同時回報未知情境，伺服器生成後下次就有。
- 台詞包下行：熱門鍵的句子打包走 CDN（SRV-01 第 7 章），離線也能用。
- 轟炸防護（同鍵只生成一次、全域併發上限、Render 斷路器、伺服器指定冷卻）見 `docs/遊戲規格文件/系統規格書/雲端伺服器抗轟炸與連續請求防護規格書.md (doc_spec_1618)`（SRV-10）第 6 章。

### 5.1 線上生成預設關閉（總PM 審查第 4 點）

上線初期的主力是**預寫台詞加批次預生成**，線上即時生成只是補洞：

- 本機台詞包：現有預寫台詞（總PM 12/11 審查信估約 25MB）與書院 576 句隨安裝包出貨，離線就能用。
- 批次預生成：開發期由批次工作依遊玩紀錄挑出高頻鍵先生成、審核後打包進台詞包（第 4 章第 6 點），走 CDN 下行。
- **線上生成開關** `dialogue.onlineGeneration` 預設 `false`。要對某個請求呼叫 LLM，以下四項都要成立：
  1. 開關已由使用者確認打開；
  2. 全域每日預算還有餘額（初值訂低，先以每日 1 美元換算呼叫次數，Q-SRV-41）；
  3. 該情境已在 `dialogue.contextVariables` 宣告變因；
  4. 玩家帳號已綁定（訪客不觸發線上生成，避免大量開訪客帳號消耗預算）。
- 任一項不成立就只回全球快取或本機台詞，不報錯給玩家。

### 5.2 Render 休眠與逾時

Render 免費方案閒置 15 分鐘會休眠，喚醒約 1 分鐘（SRV-08 第 6.2 節）。所以：

- Worker 對 Render 的呼叫一律放背景（`ctx.waitUntil`），不讓玩家等；玩家當下看本機台詞。
- Worker 呼叫 Render 逾時 90 秒；逾時算一次失敗，交給 SRV-10 的斷路器。不在同一請求內重試，改由下一次同鍵 miss 時再觸發。
- 客戶端等伺服器台詞的上限維持 6 秒，逾時就繼續用本機台詞，不顯示錯誤。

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
| Q-SRV-41 | 每位玩家每日配額與全域每日預算？ | 先以每日 1 美元的 LLM 預算反推呼叫次數；線上生成預設關閉（第 5.1 節），開啟前由使用者確認預算 |
| Q-SRV-42 | 全球庫從 Render SQLite 搬到 Cloudflare（D1＋KV）的時機？ | 隨 Worker 上線一起搬；Render 只留生成 |

---

## 11. 實作卡切分（建議）

1. 立即修（可先於伺服器上線）：快取鍵補齊變因、prompt 只從鍵組出來、加「LLM 輸入都在鍵裡」測試（npc-brain 與本 repo 各一張）。
2. 記憶改封閉標籤、插槽化、自稱分段。
3. 情境宣告變因表（配表）。
4. Worker 台詞閘道：JWT、玩家配額、全域預算、取代 Origin 放行。
5. 審核流程與全球庫入庫規則。
6. 台詞包下行與場景預取。
