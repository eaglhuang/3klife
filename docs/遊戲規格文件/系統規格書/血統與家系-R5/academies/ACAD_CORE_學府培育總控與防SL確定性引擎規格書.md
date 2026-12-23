<!-- doc_id: doc_spec_0302 -->
# 學府培育總控與防 SL 確定性引擎功能規格書 (Academy Core & Anti-SL Engine)

> **所屬目錄**：[`docs/遊戲規格文件/系統規格書/血統與家系-R5/academies/`](file:///c:/Users/User/3KLife/docs/遊戲規格文件/系統規格書/血統與家系-R5/academies/)  
> **關聯總目錄**：[`doc_index_1053`](file:///c:/Users/User/3KLife/docs/遊戲規格文件/系統規格書/血統與家系-R5/academies/README.md)  
> **關聯母規格**：[`doc_spec_0288`](file:///c:/Users/User/3KLife/docs/遊戲規格文件/系統規格書/血統與家系-R5/C2_R5_遊戲性決策拍板與體驗強化增補規格書.md) §5.5、[`doc_spec_0289`](file:///c:/Users/User/3KLife/docs/遊戲規格文件/系統規格書/血統與家系-R5/C2_R5_待補數據表與Catalog定案總表.md) §5.8  
> **主要職責**：定義 36 回合修業時鐘、三態代管狀態機、防 SL 確定性 PRNG 種子流、操作即原子落盤（WAL）與異常中斷防作弊自愈機制。

---

## 1. 模組架構與時鐘生命週期

學府培育引擎（`AcademyTrainingEngine`）承擔子嗣入學後的 36 回合（**兩學年，每學年 18 回合**；12/10 裁決，原「3 年，每年 4 季，每季 3 旬」三年制寫法作廢）全生命週期運作，架構分為三層：

```
                    ┌────────────────────────────────────────┐
                    │       AcademyScenarioRouter           │
                    │   (分派學府: 潁川/幽州/江東/太學/隆中)    │
                    └──────────────────┬─────────────────────┘
                                       │
                    ┌──────────────────▼─────────────────────┐
                    │       AcademyTrainingEngine            │
                    │  (36 回合時鐘、三態代管、高光打斷點)      │
                    └─────────┬────────────────────┬─────────┘
                              │                    │
          ┌───────────────────▼──┐              ┌──▼───────────────────┐
          │  AcademyAntiSLManager│              │ BaseAcademyGimmick   │
          │ (PRNG 種子鏈、WAL 落盤)│              │ (各學府專屬小遊戲介面) │
          └──────────────────────┘              └──────────────────────┘
```

### 1.1 36 回合時間維度映射
- **總長度**：36 個訓練刻度（Turn $1 \sim 36$）。
- **年齡對齊**：子嗣於 15 歲入學。弱冠加冠禮改於第 27 回合（12/10 裁決，原第 24 回合）；兩學年制下結業年齡隨之縮短，對應年齡（推算約 17 歲）**待 PM 校準**。原「18 歲正式結業」寫法作廢。
- **時鐘刻度**（12/10 裁決：兩學年制）：
  - Turn $1 \sim 18$：第一學年，第 18 回合觸發**【期中考評（Midterm Assessment）】**（全程只考一次，打斷點在該回合開始前）與**【女神祈禱（第一學年末）】**（先祈禱、後結算）。原第 12 回合期中寫法作廢。
  - Turn $19 \sim 36$：第二學年，第 27 回合觸發**【弱冠加冠禮（Coming-of-Age Rite）】**；第 36 回合觸發**【大考結業與一頁式成長集錦（Graduation & Growth Digest）】**，結業年同樣先演女神祈禱（第 36 回合）再評級。
  - 女神祈禱全局共 **2 次**（第 18、36 回合，12/10 裁決）；原三學年三次寫法作廢。結算 `year` 為 1～2。
- **夏訓（12/10 裁決）**：第 19 回合起，共 4 回合（第 19～23 回合可開始；第 24 回合起不能開始）。
- **進度回顧（待合併）**：每 6 回合一次，於第 6、12、24、30 回合（12/10 裁決；對應 PR #3847，**待合併**，合併前以本條為準待確認）。
- **評級門檻與期中數值**：見 `學府培育畢業評級模型與三份成績單定型規格書.md`（doc_spec_1150）與 `學府培育心情季事件與期中達標規格書.md`（doc_spec_1570）。目前值 S 620／A 586／B 536（#3857 新值）、期中門檻 600，均為 **建議值待 PM 校準**。

---

## 2. 確定性防 SL 引擎技術規範（Anti-SL Engine）

為了杜絕玩家透過關閉應用、殺進程（Force-Quit）或存讀檔（SL）重刷訓練數值、彩圈大成功或戰法選項，底層強制採用兩大技術規範：

### 2.1 確定性 PRNG 種子管線（Deterministic Seed Stream）
1. **種子衍生公式**：
   子嗣在踏入學府第 1 回合瞬間，由 `GameSession` 衍生該次入學專屬的 256-bit 根種子：
   $$S_0 = \text{HMAC-SHA256}(\text{WorldSeed}, \text{ClanUUID} + \text{ChildID} + \text{AcademyID} + \text{AdmissionTurn})$$
2. **狀態轉移與消耗協議**：
   - 培育中的所有隨機事件、彩圈出現率、小遊戲抽牌、成功率判定，嚴格依序消耗 PRNG 狀態：
     $$S_{t+1} = \text{SHA256}(S_t \parallel \text{StepSalt})$$
   - 嚴禁呼叫系統原生無確定性的 `Math.random()`。
   - 所有浮點檢定改用**整數權重採樣（Discrete Integer Alias Method）**，杜絕跨平台或瀏覽器浮點運算誤差。
3. **防重刷特性保證**：
   玩家若在第 15 回合殺進程重新載入，系統從存檔讀取當前狀態機與種子 $S_{15}$，重新執行的隨機結果、數值增量與觸發事件**與退出前 100% 完全相同**。

### 2.2 操作即原子落盤協議（Write-Ahead Checkpoint）
1. **存檔提交時序**：
   ```
   [玩家點擊 UI 決策按鈕]
            │
            ▼
   Phase 1: 記憶體計算下一狀態 (NextState) 與消耗種子 (NextSeed)
            │
            ▼
   Phase 2: 執行本地 / 伺服端 SaveState 原子寫入 (Atomic Disk Flush)
            │
            ├─ [失敗] ──> 拋出 StorageError，畫面停留在決策點，禁止推進
            │
            ▼ [成功]
   Phase 3: 向前端發送 ActionCommitted 事件，開始播放結算動畫
   ```
2. **禁止內存延遲存檔**：
   任何數值結算與抽卡一旦決定，必須先落盤才顯示畫面，不存在「看到結果不滿意立刻關掉遊戲」的灰色視窗。

### 2.3 異常中斷自愈與反作弊處罰機制（Anti-Abuse Protocol）
存檔中維護 `sessionCrashCounter: number`：
- **正常關閉／保存**：重置 `sessionCrashCounter = 0`。
- **重啟偵測到未結案動作（Crash Recovery）**：
  - 讀取已落盤的最新快照，直接向玩家呈現上一動作既定之結算結果，跳過隨機動畫，要求玩家點擊確認。
  - 將 `sessionCrashCounter += 1`。
- **惡意重刷判定（CrashCounter $\ge 3$）**：
  - 若在同一決策點連續異常退出達 3 次，系統觸發「學子心浮氣躁」逞罰：
    - 當前回合數值成長鎖定為最低保底值（$+5$ 能力點）。
    - 扣減精力 20 點。
    - 鎖定接下來 2 回合無法觸發任何彩圈或專屬機制連鎖。

---

## 3. 三態代管模式與高光打斷合約

### 3.1 三態模式定義
```typescript
export enum AcademyControlMode {
  MANUAL = 'MANUAL',         // 1.00 效率：每回合手動選擇訓練與專屬機制
  SEMI_AUTO = 'SEMI_AUTO',   // 0.95 效率：設定優先級代管，遇 3 大高光強制打斷
  AUTO = 'AUTO',             // 0.70 效率：旁系一鍵結算，產出基線數值
}
```

### 3.2 半自動 3 大高光打斷點協定（Mandatory Interrupts）
在 `SEMI_AUTO` 模式下，推進過程中遇以下情境**必須暫停代管並彈出互動視窗**：
1. **第 18 回合（期中考評 Midterm Assessment；12/10 裁決，原第 12 回合）**：
   - 系統依據當前五維相較目標的差距，生成「三選一方針微調」：
     - 方針 A【揚長避短】：主力屬性獲取效率 $+20\%$，次要屬性 $-10\%$。
     - 方針 B【補齊短板】：最低屬性獲取效率 $+30\%$，消耗精力額外 $+5$。
     - 方針 C【固本培元】：每回合精力回復 $+10$，防禦生病與意外。
2. **第 27 回合（弱冠禮戰法突破 Coming-of-Age Rite；12/10 裁決，原第 24 回合）**：
   - 結合學府專屬產出與子嗣遺傳因子，提供 3 項戰術特性／戰法三選一。
3. **重大彩圈共鳴（$u \ge 1.8$）**：（註：彩圈觸發條件已由第 6 節「手機版訓練畫面四題裁定」改寫，以第 6 節為準）
   - 當名師太傅與專屬機制達成極稀有大共鳴時，強制中斷，彈出專屬高光特寫立繪，讓玩家親手按下「見證突破」。

---

## 4. TypeScript 介面定義 (Engine Interfaces)

```typescript
/**
 * 學府代號枚舉
 */
export enum AcademyId {
  YINGCHUAN = 'ACAD_YINGCHUAN', // 潁川書院
  YOUZHOU = 'ACAD_YOUZHOU',     // 幽州突騎演武堂
  JIANGDONG = 'ACAD_JIANGDONG', // 江東橫江督府
  LUOYANG = 'ACAD_LUOYANG',     // 洛陽宮廷太學
  LONGZHONG = 'ACAD_LONGZHONG', // 隆中草廬工造閣
}

/**
 * 學府修業即時狀態機快照（落盤存檔結構）
 */
export interface AcademyStateSnapshot {
  schemaVersion: 1;
  clanUuid: string;
  childId: string;
  academyId: AcademyId;
  currentTurn: number;          // 1 ~ 36
  energy: number;               // 0 ~ 100
  controlMode: AcademyControlMode;
  
  // 確定性隨機狀態
  prngSeedHex: string;          // 當前 64-char hex 種子
  stepIndex: number;            // 已消耗隨機步數
  sessionCrashCounter: number;  // 異常斷線次數計數器
  
  // 五維能力點（Talent 0~100，單項上限 500，總量上限 2000）
  stats: {
    str: number; // 武力
    lea: number; // 統率
    int: number; // 智力
    pol: number; // 政治
    cha: number; // 魅力
  };
  
  // 終生特性槽位（硬上限 3 戰法 + 2 門風特質）
  learnedTactics: string[];     // 最多 3 條
  learnedTraits: string[];      // 最多 2 條
  
  // 學府專屬機制狀態 Payload（多型保存）
  gimmickStatePayload: Record<string, unknown>;
  
  // 成長大事記（用於畢業一頁式集錦）
  chronicles: Array<{
    turn: number;
    title: string;
    description: string;
    highlightScore: number;
  }>;
}

/**
 * 訓練決策輸入動作
 */
export interface AcademyActionPayload {
  actionType: 'TRAIN' | 'REST' | 'GIMMICK_INTERACT' | 'RESOLVE_INTERRUPT';
  targetStat?: 'str' | 'lea' | 'int' | 'pol' | 'cha';
  selectedOptionId?: string;
}

/**
 * 學府專屬機制通用外掛介面
 */
export interface IAcademyGimmickHandler {
  readonly academyId: AcademyId;
  initGimmickState(seedHex: string): Record<string, unknown>;
  onTurnStart(state: AcademyStateSnapshot, rng: IDeterministicRng): void;
  onTrain(state: AcademyStateSnapshot, targetStat: string, rng: IDeterministicRng): {
    statBonusMultiplier: number;
    extraEnergyCost: number;
    gimmickLogs: string[];
  };
  onTurnEnd(state: AcademyStateSnapshot, rng: IDeterministicRng): void;
}
```

---

## 5. 單元測試與驗收標準 (Acceptance Test Suite)

1. **TC-CORE-01：PRNG 確定性回放驗證**：
   - 輸入相同的 `WorldSeed + ClanUUID + ChildID`。
   - 模擬兩次獨立執行相同的 36 回合訓練動作序列。
   - **斷言**：兩次產出的最終五維數值、彩圈觸發回合數、手牌／事件完全一致，Byte-level 雜湊相等。
2. **TC-CORE-02：操作即原子落盤防 SL 驗證**：
   - 在第 18 回合（12/10 裁決，原第 12 回合）彈出期中考評選項時，強制注入程序中斷信號（`process.exit(1)`）。
   - 重啟系統載入存檔。
   - **斷言**：存檔狀態精確停留在第 18 回合期中選項等待輸入狀態，且 `sessionCrashCounter` 正確自增為 1。
3. **TC-CORE-03：五維總量硬天花板約束驗證**：
   - 注入作弊級別的超高彩圈加成（例如每回合 $+100$）。
   - **斷言**：在任意回合與結業時，單項五維始終被 `Math.min(500, val)` 限制，五維總和始終被 `Math.min(2000, total)` 限制。

---

## 6. 手機版訓練畫面（使用者裁定 2026-12-23）

> **狀態**：草圖定稿前不改畫面，尚未實作。本節為手機版訓練畫面的規格依據，與本檔舊敘述衝突時以本節為準。

### 6.1 方向

- 學府畫面先設計手機版。
- 圖與特效動態豐富，讓學員在場景裡上課，有帶入感。
- 參考《賽馬娘》的主構圖與節奏，外觀要有自己的設計，不照抄素材與彩圈造型。

### 6.2 選課與上課流程

1. **選課**：大立繪在畫面中央。決定後切換到上課場景，由學員與陪練的 Q 版角色做動作，時長約 2～3 秒。
2. **蓄勢爆發**（暫名；程式內部仍叫 rainbow，舊文件稱彩圈）：代表「好感夠高，且陪練來到陪練教官的專長課」（判定不看學員專長）。
   - 表現：不用彩虹圓圈。符合條件的陪練 Q 頭整顆縮放晃動、像快爆炸，周圍隱隱有七彩氣流。玩家決定後真的爆炸，噴出大量「+數字」，再收進五圍。畫面以使用者核准的草圖為準。
   - 觸發只看兩個條件，符合就亮：
     - 陪練好感 80 以上。
     - 這回合陪練來到該陪練教官的專長課。專長來源依序為：教官快照 `mentor.specialty` → `academy-course-placement.json` 的 `specialtyByGeneralId` → 類別預設 → 智力（`int`）。唯一來源為 `AcademyCourseStation.ts`（約第 223 行），不看學員專長。
   - 沒有冷卻、整局上限、保底。不設同課冷卻（原 6 回合）、全域冷卻（原 3 回合）、整局上限（原 10 次），也不設第 6 回合前與最後幾回合的保底強制亮。
   - 保留防中斷重來的鎖定（屬防 SL 機制，不是玩法限制）。
   - 加成：多位同時蓄勢時加成相乘，總倍率最多 3.5 倍；單人加成不低於 +50%。確切數值待量測後由總PM 定。程式尚未修改。
   - 實作提醒：不可把 `rainbowMaxPerRun` 設成 -1，現行判斷會變成永遠不亮。
   - **數字加總規則**：
     - 程式要給畫面每位陪練的貢獻與總加成。
     - 噴出來的所有「+數字」加總，必須等於實際增加的能力值（已含失敗、上限封頂與取整之後的最終值）。
     - 相乘的總加成，按各人單獨加成的比例分給每位。取整後的餘數用最大餘數法補齊，順序以陪練 id 固定，重播結果相同。
     - 基礎訓練量另列一份，不算進陪練。
3. **選課按鈕兩下確認**：
   - 第一下：顯示漲幅、失敗率、會來陪練的人。
   - 第二下：正式決定，確認一次後上課。
   - 畫面三畫格（依 #5386 規格案，待草圖定稿）：① 現有中央立繪與課程；② 第一下預覽（漲幅、失敗率、陪練）；③ 第二下確認後 2～3 秒 Q 版上課，再結算。
   - 驗收（現況未改，待實作）：A→B→返回須零消耗；確認一次；有 stage 與無 stage 兩種狀態皆須先預覽再上課（現行 `tapCourse` 僅有 stage 才預覽，無 stage 第一下直接 TRAIN）；檢查 412×892 與窄屏。
4. **大立繪三張**：童年、少年、成年各一張。先沿用現有圖頂著。童年與少年一律端莊服裝。

### 6.3 待定項目

- 蓄勢爆發加成數值（好感門檻已定為 80；總倍率上限 3.5 倍、單人不低於 +50%；確切數值待量測，由總PM 定）。
- 陪練「擅長課」判定來源已由總PM裁定（見 6.2）：以陪練教官專長為準，不看學員專長。周瑜（統）、魯肅（魅）維持原定。`sima-hui`（司馬徽）在 `generals.json` 查無，為學府專屬 NPC（見學府怪答案與童言圖鑑規格書 shard-a），此處僅註記，設定不刪除。
- 三張大立繪的正式美術。
- 第 3.2 節第 3 點「重大彩圈共鳴（$u \ge 1.8$）」是否保留，待與本節彩圈定義對齊。
