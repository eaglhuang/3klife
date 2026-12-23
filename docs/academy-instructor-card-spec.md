<!-- doc_id: pending（不跑 doc-id-registry，由總PM統一登錄） -->
# 學府教官卡統一規格（PROG-2-12615，第一個小 PR：純資料＋純模型）

狀態：規格草案。使用者已裁定的規則照寫；所有價格與機率數字是**占位值，待PM定價**。

## 1. 使用者裁定（不再詢問）

1. 十連：教官券優先，不足用靈玉補。
2. 天井 50 抽，沿用 `gacha-config.json` support-pool 的 `grandPityThreshold`。
3. 重複卡自動升星（0–5），滿星轉碎片。
4. 靈玉只能買抽卡次數，不能直接買卡。
5. 機率公開，畫面上可查。
6. 統一卡 id 與稀有度 SSR／SR／R，舊 epic／legendary 對映過來。

## 2. 現況三套資料

| 檔案 | 張數 | id 形式 | 稀有度 | 使用處（grep） |
|---|---|---|---|---|
| `academy-support-cards.json` | 25 | `SUP_<NAME>`（另有 `ITEM_SUPCARD_*`） | SSR/SR/R | `AcademyCourseStation`、`SupportCardConfig`、`SupportPoolValidator` |
| `mentor-support-cards.json` | 15 | `SUP_<NAME>_<R>_01`，鍵是 `General_ID` | SSR/SR/R | `MentorSupportCatalog`、`MentorCard`、`MentorPassiveSavings` |
| `support-cards.json` | 5 | 小寫 slug（`da-qiao`），**內容是紅顏**不是教官 | epic/legendary/rare | `GachaConfig`（support-pool 紅顏池候選） |

注意：mentor 檔 `SUP_ZHOUYU_SR_01` 實際稀有度是 SSR、`SUP_PANG_SSR_01` 是 SR，id 內的稀有度字樣與欄位不符，**以欄位為準**，新 id 不再把稀有度寫進 id。

## 3. 統一 id 規則

- 一張卡一個 `cardId`；同一武將的不同姿勢／服裝／來源各是一張卡，共用 `personId`（像賽馬娘支援卡，同角色可有多張）。
- 格式：`ICARD_<NAME>[_<主題後綴>]`，正規式 `^ICARD_[A-Z0-9_]+$`，**不含稀有度、不含版本號**。
- academy 線：`SUP_X` → `ICARD_X`（無後綴）。
- mentor 線：`General_ID` 轉大寫底線加 `_MENTOR`（`zhao-yun` → `ICARD_ZHAO_YUN_MENTOR`）。
- 紅顏線：紅顏池 slug 轉大寫底線加 `_HEROINE`（`cai-wenji` → `ICARD_CAI_WENJI_HEROINE`），`pools` 只有 `heroine`，**不併入教官卡**、不進教官池。
- 例：趙雲有 `ICARD_ZHAO_YUN`（academy，R）與 `ICARD_ZHAO_YUN_MENTOR`（mentor，SSR）兩張，`personId` 都是 `zhao-yun`，各自保留原稀有度。
- 之後同一線再出同人新版，用主題後綴（例 `ICARD_ZHAO_YUN_<主題>`）。
- 合計 45 張：教官池（`pools` 含 `instructor`）40 張（SSR 14／SR 16／R 10），紅顏池 5 張。

## 4. 稀有度對映

| 舊值 | 新值 |
|---|---|
| SSR／SR／R | 不變 |
| legendary | SSR |
| epic | SR |
| rare | R |

每張卡的稀有度等於其來源稀有度（只經上表對映），**不因同人另有卡而升級**。測試逐張驗證。mentor 檔 id 內的稀有度字樣與欄位不符時以欄位為準。

**使用者裁定（12/22）：同一武將可以有不同稀有度的教官卡。** 教官卡是「卡片」，不是真實的武將名冊：例如趙雲的學府卡是 R、趙雲的 mentor 卡是 SSR，兩張各自保留稀有度。因此：稀有度只寫在卡上（`instructor-cards.json` 的 `rarity`），不寫進武將資料（`generals.json`），也不把卡的稀有度顯示成武將本人的稀有度；武將本人的稀有度（星等、名冊、立繪等級）與教官卡無關。

## 5. 欄位去留

統一檔 `instructor-cards.json` 只放**身分索引**，不複製數值，避免三份真相：

| 欄位 | 去留 |
|---|---|
| `cardId`、`kind`、`rarity`、`personId`、`name`、`nameKey`、`artKey`、`pools`、`legacy`、`dataRef` | 保留於統一檔 |
| academy 的 `focus`／`favoredCourse`／`role`／`mult`／`hintTactics`／`events` | 留在 academy 檔，由 `dataRef.academy` 指回 |
| mentor 的屬性加成／友情／訓練效果／爆發率／羈絆夥伴／星等 | 留在 mentor 檔，由 `dataRef.mentor` 指回 |
| support-cards 舊 `rarity`（epic/legendary） | 淘汰，改讀對映表；`routeType`／`rushPrice` 等紅顏專屬欄位留原檔 |
| `usage: academyOnly` | 留 academy 檔 |

後續 PR 再決定是否把數值正式搬進統一檔。

## 6. 相容方案

- 不刪舊檔、不改舊讀取者。
- `instructor-card-aliases.json`：`cardIdAliases`（舊 id → 新 id，**一對一**：每個舊 id 只指到自己那張卡，兩張舊卡不共用新卡；含 `SUP_*`、`ITEM_SUPCARD_*`、mentor `Support_ID`、紅顏 slug）、`mentorGeneralIdToCardId`（mentor 存檔以武將 id 為鍵，指向 `_MENTOR` 那張）、`rarityMap`。
- 轉接層：`assets/scripts/core/gacha/InstructorCardCatalog.ts` 的 `resolveInstructorCardId`（新 id 原樣，舊 id 走別名，未知回 null）與 `resolveCardIdByMentorGeneral`。存檔中舊 id 永遠可解析；新 id 只在新程式碼使用，存檔欄位本 PR 不動、`SAVE_VERSION` 不動。

## 7. 抽卡規則模型

`assets/scripts/core/gacha/InstructorGachaRules.ts`（純函式，rng 與餘額皆參數傳入）、數值在 `instructor-gacha-rules.json`。

- 費用：`planPullCost(n, tickets, jade, rules)`，券優先，缺的抽數用靈玉補；靈玉不足回 `affordable:false` 與 `jadeShortage`，且 `ticketsUsed`、`jadeUsed` 皆為 0（不扣任何東西）。扣款用玩家既有的靈玉錢包（`gems`，與資源列同一來源，不另開 `economy.spiritJade`）；扣款由後續 PR 接。
- 靈玉價格（使用者 12/22 定案：十連 1350）：單抽 150 靈玉；十連 1350 靈玉。十連每一抽的靈玉＝1350÷10＝**135**（暫定，待總PM 確認；程式由 `jadeTen` 算出，不另存）。十連混券：用 k 張教官券收 (10−k)×135，即 1350、1215、1080…135、0。不照紅顏池混付算法（紅顏池用 1 張券時靈玉仍收 1350，券等於白用，不採用）。`jadePriceOf`／`jadePerPullFor`／`planPullCost` 是唯一報價來源；確認視窗、餘額不足、機率說明頁、回執都經由它們，不另寫數字。
- 天井：`pullOnce` 第 `hardPity`（50）抽強制 SSR；出 SSR（自然或天井）計數歸零。
- 十連：整批無 SR 以上時，最後一抽補到 SR（沿用現有 10 抽保底精神，`tenPullMinRarity`）。
- 重複卡：`applyPulledCard`，新卡 0 星；重複 +1 星至 5；滿星轉碎片（依稀有度）。
- 機率公開：`getPublicRateView(rules, pool)` 回各稀有度機率、單張機率（稀有度機率 ÷ 池內該稀有度張數，由傳入卡池算）、加總、天井規則文字鍵與參數；公布的是**基礎機率，不含天井**（`basis: 'base-no-pity'`）。

## 8. 占位數值清單（待PM定價）

| 設定 | 占位值 |
|---|---|
| 一抽教官券數 `cost.ticketPerPull` | 1 |
| 一抽靈玉 `cost.jadePerPull` | 150（沿用現有單抽價，非定案） |
| 機率 SSR／SR／R | 3%／17%／80% |
| 十連保底 | 至少 1 張 SR |
| 滿星重複轉碎片 SSR／SR／R | 30／15／5 |
| 天井 | 50（使用者已定，非占位） |
| 最高星 | 5（使用者已定） |

## 9. 未決事項

1. ~~編組時同一 `personId` 的多張卡能否同時上場~~：已裁定**不能**（見 §11）。
2. 9 張名士類（無對應武將）的美術：沿用剪影或另畫（`#5208` 的 `instructor-card-art-map.json` 處理）。
3. 紅顏池與教官池是否合併：本 PR 僅以 `pools` 標記，不改現有卡池行為。
4. ~~碎片用途~~：已裁定只用來補教官升星，不能換 SSR（見 §11）。

## 10. 後續小 PR 拆分建議與依賴

| 順序 | 內容 | 依賴 |
|---|---|---|
| 1 | 本 PR：資料＋模型＋規格 | — |
| 2 | 靈玉扣款接玩家既有 `gems` 錢包（伺服器有的話由伺服器扣，見 `IInstructorServerGachaPort`）與教官券／星等／碎片存檔欄位、`SAVE_VERSION` 遷移 | 1 |
| 3 | 抽卡服務接線：用模型扣券／靈玉、寫入星等與碎片，接 `LocalGachaApi` | 1、2 |
| 4 | 十連結果與卡面：沿用 `#5208` 美術映射，結果卡顯示升星／碎片小標（i18n 已備） | 3、#5208 |
| 5 | 機率公開說明頁（讀 `getPublicRateView`） | 1，文字鍵待 i18n 管理員併入總檔 |
| 6 | 付費畫面：靈玉購買抽數（只買抽數） | 2、3、PM 定價 |
| 7 | 舊讀取者逐步改吃統一 id（academy／mentor 載入處呼叫別名層） | 1 |
| 8 | 編組畫面與羈絆圈（6 張牌組） | 7 |

## 11. 已裁定事項（PROG-2-12618）

1. **同一 personId 的兩張卡不能同時編組**（例：趙雲 R 與趙雲 SSR 只能上一張；紅顏卡與教官卡同人也算同一人）。純函式 `findDuplicatePersonIds(cardIds, cards)`、`canAddToFormation(formation, candidateId, cards)` 在 `InstructorFormation.ts`，編組畫面與存檔驗證都用它。
2. **機率 SSR 3%／SR 17%／R 80%、滿星重複轉碎片 SSR 30／SR 15／R 5 為 PM 暫定值**，改數字只動 `instructor-gacha-rules.json`。
3. **碎片只用來補教官升星，不能換 SSR。**
4. **一抽靈玉 150 仍是占位，待使用者定價**；機率說明頁不顯示靈玉價格。
5. **personId 一致**：同一人在教官卡與紅顏卡必須同一個 personId，且對得到武將的就必須是 `generals.json` 的 id（甄姬 `zhen-ji`、蔡琰 `cai-yan`、黃月英 `huang-yue-ying`）。只有 9 張名士卡（`sima_hui` 等）沒有對應武將。紅顏池的舊 slug（`zhen-mi`、`cai-wenji`、`huang-yueying`）只留在別名表，不再當 personId。cardId 與稀有度不變。

## 12. 機率說明頁（PROG-2-12618）

- 入口：轉蛋畫面（gacha-ds3，玩家實際看到的那套；`gacha-main`、`gacha-screen`、`gacha-preview-main` 為舊版不使用）教官池（`mentor-pool`）的「機率」鈕，位置由執行期量測空位決定，找不到空位就不顯示。
- 內容：`buildInstructorRatePage(rules, pool, pullsSinceTop, textOf)`，全部數字來自 `getPublicRateView` 與 `instructor-gacha-rules.json`；註明公布的是基礎機率、不含天井。
- **旗標預設關**（`instructorRatePageEnabled`，網址 `?instructorRatePage=1` 才開）：線上教官池（`POOL_SUPPORT`）目前仍是 UP 池，SSR 軟 50 硬 90、SR 硬 10、只收教官券、抽到的是 25 張學府支援卡、重複走傳承 +1／學分，**還不是本規格的規則**。等 §10 第 3 項抽卡服務接上新規則後，才把預設改為開。
