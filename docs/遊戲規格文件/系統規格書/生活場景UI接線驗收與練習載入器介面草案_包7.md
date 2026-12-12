# 生活場景 UI 接線驗收清單與生活技能練習載入器介面草案（包 7）

> 狀態：`draft`｜任務：`PROG-2-10516`｜對照基準：`#2962`（包 3 生活場景 UI 規格與台詞草稿）、`#2970`（包 5 生活技能最小練習細則）、`origin/master` 既有資料檔
> 說明：本文件只定義驗收清單與介面草案，**不實作程式、不改資料檔**。

## 一、生活場景 UI 與台詞接線驗收清單

對照 `assets/resources/ui-spec/layouts/life-scene-panel.json`、`assets/resources/data/life-scenes.json`、`assets/resources/data/life-scene-lines.json`。每項需附實機截圖（使用者已開好的編輯器或 `http://localhost:7456`，不另開第二個）。

| 編號 | 驗收項 | 判定依據 | 截圖 |
| --- | --- | --- | --- |
| L-1 | 場景背景依 `sceneId` 載入對應 `assets/resources/life/scenes/<sceneId>.png` | 六張已入庫場景（PROG-2-10501～10506）皆能顯示，無黑框、無佔位色 | 每場景一張 |
| L-2 | 進場景時台詞只播一句 | `life-scene-lines.json` 的 `lines` 隨機取一；台詞以 `key` 查 i18n，畫面不出現中文字面 | 進場一次 |
| L-3 | 台詞 `gender` 參數正確套用 | `any`／`male`／`female` 三值；目前全為 `any`，切換測試資料時選對應版本 | 測試資料各一張 |
| L-4 | 下方三分之一為低細節台詞區 | 台詞文字不壓在人物或主要物件上 | 手機 16:9 一張 |
| L-5 | 錨點與相對比例 | layout 無寫死像素；縮放視窗時台詞區不溢出 | 兩組比例各一張 |
| L-6 | 禁用字樣 | 畫面與台詞不出現「AI」「系統」字樣（依 `feedback_no_ai_system_wording`，引導官用代號阿米） | 文字搜尋結果 |
| L-7 | 四語系鍵值齊全 | `life.scene_line.*` 在 zh-TW、zh-CN、en、ja 皆有值；en／ja 標示為初稿待校 | i18n 檢查輸出 |

## 二、生活技能 5 項練習資料載入器介面草案

對照 `assets/resources/data/life-skill-practice-mini.json`（包 5，`provisional: true`，5 項 30 秒小練習：鍛造 smithing、釣魚 fishing、烹飪 cooking、醫術 medicine、書法 calligraphy）。本節只定義介面，實作留待後續派工。

### 2.1 資料來源

- 單一檔案：`assets/resources/data/life-skill-practice-mini.json`。
- 結構欄位：`schema`（`life-skill-practice-mini.v1`）、`durationSecMax`（30）、`outcomeMultipliers`（success 1.5／draw 1.0／fail 0.5）、`games.<skillId>`（各項 input 與數值）。

### 2.2 介面草案（TypeScript 型別，僅供參考）

```ts
type PracticeSkillId = 'smithing' | 'fishing' | 'cooking' | 'medicine' | 'calligraphy';
type PracticeOutcome = 'success' | 'draw' | 'fail';

interface PracticeGameConfigBase {
  input: 'tap' | 'hold_release' | 'tap_or_swipe' | 'select_two' | 'drag_stroke';
  baseExp: number;
  maxBonusExp: number;
}

interface LifeSkillPracticeMiniConfig {
  schema: 'life-skill-practice-mini.v1';
  durationSecMax: number;
  outcomeMultipliers: Record<PracticeOutcome, number>;
  games: Record<PracticeSkillId, PracticeGameConfigBase & Record<string, unknown>>;
}

interface LifeSkillPracticeLoader {
  /** 載入並驗證設定；schema 不符或缺任一 skillId 時回傳錯誤，不靜默補值。 */
  load(): Promise<LifeSkillPracticeMiniConfig>;
  /** 取單一項設定；未知 skillId 回傳 null。 */
  getGame(skillId: PracticeSkillId): PracticeGameConfigBase | null;
  /** 依結果計算經驗：baseExp + 獎勵經驗 × outcomeMultipliers[outcome]，四捨五入取整。 */
  computeExp(skillId: PracticeSkillId, bonusRatio: number, outcome: PracticeOutcome): number;
}
```

### 2.3 驗收要點（未來實作時）

- 五項皆能載入；缺項或 schema 不符要報錯，不得默默給預設值。
- `computeExp` 的 `bonusRatio` 取值範圍 0～1，超出範圍夾住並記錄。
- 數值只從 JSON 讀，不寫死在程式；`provisional: true` 期間允許 PM 調整。
- 單機版與伺服器版走同一介面（依共用框架規範，本機 adapter 承接存檔與經驗寫入）。

## 三、待 PM 裁決事項

1. 生活場景台詞 en／ja 初稿是否先給翻譯品質檢查，或直接進 i18n 待校狀態。
2. 練習經驗寫入走「技能框架」或另開練習專用通道（建議走技能框架，避免第二套經驗表）。
3. `computeExp` 四捨五入規則採 `Math.round` 或 `Math.floor`（建議 `Math.round`）。

## 四、非目標

- 不實作場景 UI、台詞播放、練習小遊戲本體。
- 不修改 `life-scene-panel.json`、`life-scene-lines.json`、`life-skill-practice-mini.json`。
