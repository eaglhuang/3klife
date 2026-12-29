# v67 預做報告：神器強化與學府開放條件（純邏輯）

派工：總PM 1040 派 v67 預做。只寫純邏輯與測試，不接畫面、不加存檔欄位、不動現有價格與機率。
基底：cloud/v66-r42 = 559b4b5f87b259311893d02d81a6126ee9d3a983。

## 提交與補丁
| 提交 | 內容 | 補丁 |
|---|---|---|
| 3e3e5bdba | 神器強化計算 | docs/patches/v67-a-artifact-enhance.patch |
| 64f2d2fcf | 學府開放條件判定 | docs/patches/v67-b-academy-open-gate.patch |

補丁以 git format-patch 產生，基底 559b4b5f8。總PM 統一推到 cloud/v67-pure-1。

## 驗證
- `npx tsc -p tsconfig.test.json --noEmit`：0 錯。
- tests/ArtifactEnhance.test.ts：14 項全過（以臨時執行檔跑，跑完已刪）。
- tests/AcademyOpenGate.test.ts：10 項全過（同上）。
- 未跑：全套測試、compute-gate。未產生 .meta。

## 一、神器強化（ArtifactEnhance.ts）
- 輸入：神器等級、武將對應技能等級、店鋪等級（皆為整數）。
- 成功率 = clamp(基礎[神器等級] + 技能×0.01 + 店鋪加成[店鋪等級], 0, 0.95)。
- 暴擊率 = 技能等級 × 0.04（總PM 指定）。
- 亂數由呼叫端傳入，固定順序：先擲成功，再擲暴擊；r < 機率 即命中。
- 成功：等級 +1，不超過最高級。失敗：等級不變，不掉級、不壞，只扣材料。
- 暴擊：退回 floor(材料÷2)，實際消耗 ceil(材料÷2)。暴擊與成功獨立，兩種結果都適用。
- 已達最高級回 max_level；非法輸入（NaN、非整數、負數、超過上限）回 invalid_input。rng 超出 [0,1) 才丟錯（呼叫端錯誤）。
- 數字：assets/resources/data/artifact-enhance.provisional.json。

### 與倉庫既有規格的對照
- 倉庫（基底 559b4b5f8）的程式與規格文件中，沒有「神器強化」或「強化」功能，也沒有裝備等級或強化等級欄位。
- 最接近的是裝備與寶物槽（GeneralBackpack 的 TREASURE 槽、equipGear），只有穿脫，沒有等級。
- 無既有用詞可對齊，用詞以本派工為準。是否「神器」即寶物槽，請總PM 確認。

### 暫定值（總PM 未給，待裁）
| 項目 | 值 |
|---|---|
| 神器最高級 | 5 |
| 技能最高級 | 10 |
| 店鋪最高級 | 5 |
| 基礎成功率（依神器等級 0～4） | 0.90, 0.75, 0.60, 0.45, 0.30 |
| 技能每級加成 | +0.01 |
| 店鋪加成（依店鋪等級 0～5） | 0, 0.03, 0.06, 0.09, 0.12, 0.15 |
| 材料（依神器等級 0～4） | 10, 20, 30, 45, 60 |

總PM 指定、非暫定：成功率上限 0.95；暴擊率每技能級 4%。

### 規則上我自行決定、請裁
1. 成功是否升一級：定為成功升一級。
2. 暴擊是否適用於失敗：定為適用，失敗時也退一半材料。
3. 奇數材料：退回向下取整，消耗向上取整（例：45 → 退 22、耗 23）。
4. 技能與店鋪等級的來源：呼叫端傳入，本模組不查。

## 二、學府開放條件（AcademyOpenGate.ts）
- 位置：core/systems/nurture/（與既有學府檔同一子目錄，只新增檔）。
- 第 k 級（1 起算）需同時達到：學府聲望 ≥ reputation[k−1] 且佔有城數 ≥ cities[k−1]。
- 門檻：聲望 0/40/100/150/200，城數 0/0/2/4/7（總PM 給定）。存於 assets/resources/data/academy-open-gate.json。
- 依序開放：從目前等級往上一級一級判定，遇到未達即停，不跳級。
- 開了不回收：回傳 level 不低於 currentLevel；呼叫端需自行保存 level。
- 回傳：previousLevel、level、newlyOpened（依序）、next（下一級的聲望差與城差；全開後為 null）。
- 非法輸入（聲望 NaN／負數／非有限、城數非整數或負數、等級非整數或超過最高級）回 ok:false，不丟錯。

### 與既有學府判定的衝突（請裁）
1. 既有 assets/scripts/core/systems/nurture/AcademySchoolUnlock.ts 已有學府開放判定，門檻檔為 academy-school-unlock.json。它的條件是年份、名聲、已結業屆數，五所學府各自門檻（名聲 0/100/200/300/400）。
2. 本次規格是聲望與佔有城數，兩套規則並存。請裁：取代既有判定，或並存；若並存，畫面用哪一套。
3. 「學府聲望」在倉庫中沒有對應變數。既有的是「名聲」（fame，AcademySchoolUnlock 用）與「祠堂聲望」（clanPrestige，GameSession 用）。請裁：學府聲望取哪一個來源。
4. 佔有城數可用 CityStartOwners.ts 的 playerCityIds(seat).length；本模組不直接查，由呼叫端傳入。
5. 等級 1～5 與五所學府的對應未定義；本模組只到級數，不指定哪一所學府。

## 三、待總PM 裁定事項彙整
- 神器是否即寶物槽；神器強化是否正式立項。
- 上列暫定數字（第一節表格）。
- 上列四項規則自行決定（成功升級、暴擊適用於失敗、奇數取整、等級來源）。
- 學府開放與既有 AcademySchoolUnlock 的關係、學府聲望來源、級數與學府的對應。

## 四、未做
- 未接畫面、未加存檔欄位、未改價格與機率。
- 未改既有學府四類檔、未改 AcademySchoolUnlock.ts。
- 新 .ts 與 .json 未附 .meta（Cocos 編輯器會產生，依規定不手產 uuid）。
- 雜事未另派 lite agent（本次為直接實作）。
