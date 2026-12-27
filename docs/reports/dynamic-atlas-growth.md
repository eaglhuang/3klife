# 動態合圖成長分析（引擎 3.8.8 原始碼，唯讀調查，未改碼、未實機量測）
引擎檔簡稱：AM=dynamic-atlas/atlas-manager.ts、A=dynamic-atlas/atlas.ts、TU=assembler/label/ttfUtils.ts、L=components/label.ts、SF=assets/sprite-frame.ts、FU=label/font-utils.ts、LF=label/letter-font.ts。專案路徑相對 assets/scripts。

## 結論
- BITMAP 每次重排都佔**新格**，舊格不回收。這是漲到 5 張的機制（原始碼確認）。哪些 Label 佔最多**未量測**。
- 首要嫌疑（推定）：戰報。每追加一行，所有段落 Label 強制重畫，合計高度上限 1920px。
- 傷害飄字**不是**原因：它是 NONE。場景切換引擎已自動 reset，「每場結束 reset」等於沒做事。

## ① 引擎行為
- BITMAP 重排：先 deleteAtlasSpriteFrame 再 pack（TU:128-145、209-221）。刪除只移除索引與計數（AM:240-249、A:168-172）；插入游標只往前（A:96-107、140），舊像素區不覆寫。整張圖 count 歸零才 destroy（AM:262-272）。
- 觸發重排：字串／顏色有變（L string setter、ui-renderer.ts:194-199、L `_updateColor`）、重新啟用（ui-renderer.ts onEnable）、尺寸／錨點改變（ui-renderer.ts:621-624）、`updateRenderData(true)`（L:932 附近，同字也重畫）。移動位置、UIOpacity 不觸發。
- Label 銷毀：先 `_resetDynamicAtlasFrame` 再 `destroy()`（L destroyTtfSpriteFrame），此時 original 已空，AM:241 直接 return，所以索引與計數**不會扣**，整張圖幾乎不可能被判為空。
- 5 張滿了以後 index 停在上限，之後一律回 null（AM:154-159、189、205-208）。記憶體封頂 5×16MB，新字與新圖改用自己的貼圖，draw call 上升。
- 推定：TTF Label 不受 maxFrameSize=512 限制。packable 只在貼圖掛上時檢查（SF:1406），當時 canvas 是 1×1（TU:102-106）；之後換尺寸只改 rect（text-processing.ts:570-579、SF:361-371），不重查。大段落會整塊進圖。
- CHAR：不進動態合圖（TU:210）。用全域共用字元圖，3.8.8 是 **1024×1024**，不是 2048（LF:30-31）。以字＋字級＋字型＋色＋外框為鍵（FU:453-461），同鍵不重畫；滿了 warnID 12100 且缺字（FU:316-318、407-417）。切場景清空（FU:294、390-401）。
- NONE：每個 Label 自己一張貼圖，重畫時原地 reset／上傳（text-processing.ts:554-576），不佔動態合圖。
- BMFont：字型頁整張打包一次（bmfontUtils.ts:300），換字不新增（A:84-91）。
- SpriteFrame 進圖條件：enabled、未打包過、packable（AM:189-192、289）；LINEAR 且無 mip（AM:195-198）；Texture2D、未壓縮、**整張貼圖**寬高 ≤512（SF:465、1175-1191）。畫進圖的是整張貼圖，不只 rect（A:93-127）。由 simple:55、sliced:94、tiled:74 呼叫（filled 未查）。
- SpriteFrame 回收：只有 `destroy()`（資源釋放）時扣索引（SF:942-946），空間一樣不重用；節點銷毀或停用不回收。
- 場景切換：監聽 BEFORE_SCENE_LAUNCH 做 reset（AM:75-83、162-164；director.ts:471 發出）。大廳↔讀取↔戰鬥都會清。
- enabled 預設：網頁開；原生／小遊戲因 CLEANUP_IMAGE_CACHE=true 而關（AM:170、macro.ts:1132、1139-1141）。
- 專案沒有改 enabled／maxAtlasCount／maxFrameSize／CLEANUP_IMAGE_CACHE（assets、settings、build-templates、extensions、tools 搜尋無結果）。

## ② 專案中 BITMAP 的來源
設定處（scene/prefab 序列化值全是 0=NONE；assets 的 JSON 沒有 cacheMode）：
- battle/views/BattleLabelBatcher.ts:68-69 **主要來源**：Canvas 下（略過 UnitOverlayRoot）啟用中、NONE、fontSize<40 的 Label 一律改 BITMAP；BattleScene.ts:593 掛載。
- battle/views/UnitRenderer.ts:2037（地形標）、3340（兵種／血量）、3557（攻／兵種／血量）、3581（武將名）
- battle/views/UnitStatusIconBar.ts:306（狀態字）、330（回合／層數）、370（溢出數）
- battle/views/SkillPreviewBadges.ts:72；ui/components/TigerTallyComposite.ts:88（卡面全部文字）

戰鬥中高頻（字寫入處）：
| 內容 | 檔:行 | BITMAP 依據 |
|---|---|---|
| 戰報（每行觸發、全段重畫） | ui/components/BattleLogRunLabels.ts:39-40；呼叫 BattleLogComposite.ts:175→276 | 推定：面板開過一次後被 :68 轉換 |
| 單位血量／攻擊 | UnitRenderer.ts:2177-2179、3019-3024 | 明設 |
| 狀態回合／層數 | UnitStatusIconBar.ts:341、347-348 | 明設 |
| 糧、回合（含時限） | ui/components/BattleHUDComposite.ts:881、887 | 推定（:68） |
| SP／大招 | BattleHUDComposite.ts:483-485 | 推定（:68；SP 面板註記已隱藏 :223） |
| 要塞血量、狀態列 | BattleHUDComposite.ts:894、969、983、996 | 推定（:68） |
| 手機 HUD 的鼓舞／回合 | ui/components/BattlePhoneHud.ts:340-341、363 | 推定（:68） |

低頻：SkillPreviewBadges.ts:37（預覽傷害，開關時）；TigerTallyComposite.ts:594、603（出征卡兵糧需求）；UnitStatusIconBar.ts:196、386；UnitRenderer 地形標／武將名。
不進合圖（NONE）：傷害飄字 core/systems/FloatTextSystem.ts:434、195（掛 UnitOverlayRoot，UnitRenderer.ts:545）；SP 飄字 UnitRenderer.ts:1655。

戰報細節：BattleLogRunLabels 對每段呼叫 `updateRenderData(true)`，內容沒變也佔新格；BattleLogComposite.ts:52、221 為上限 1920、RESIZE_HEIGHT。推定：面板寬約 300-400px 時，滿版一次刷新約 0.6-0.8M 像素，一張 2048² 只夠約 5 次。面板預設收合（:75），**從沒打開過就仍是 NONE，此嫌疑不成立**（推定：依賴 Batcher 未在面板建好、收合前掃到它）。打開過一次轉成 BITMAP 後，**收合期間每行戰報仍全段進圖**：updateRenderData(true) 不看 active（L:961-972）。

## ③ 修法與代價
| 修法 | draw call | 風險／代價 |
|---|---|---|
| A. Batcher 跳過 `overflow===RESIZE_HEIGHT`（戰報與其他段落） | 戰報展開時每段 +1；收合 0 | 一行；複製出的段落繼承 overflow。若戰報非主因則效果小 |
| A2. 戰報只重畫有變的段落 | 不變 | 只減速率，仍持續成長 |
| B. 高頻數字改 NONE | 每個 +1（例：10 單位×血／攻≈+20） | 零成長、外觀不變；HUD 要同時讓 Batcher 排除，否則又被轉回 |
| C. 高頻數字改 CHAR | CHAR 之間可合批，但與動態合圖不同貼圖；同層混用會斷批 | **粗體會消失**（LF:32、81-88 不吃 isBold）；1024² 全場共用，中文／多色多字級易滿而缺字（專案 LabelCjkCache 已禁 CJK） |
| D. maxAtlasCount 5→2 | 更早滿，之後新圖／字不打包，上升 | 只把記憶體封頂 80→32MB，不解決成長；需在建任何圖集前設 |
| E. 戰鬥結束 reset | 無變化 | 切場景時引擎已做，免做 |
| E2. 戰鬥中（回合交界）reset | reset 後重新打包，恢復合批 | 舊圖集銷毀，SpriteFrame 的 UV／貼圖會還原（A:197-226、SF:1161-1169），但畫面上元件的 renderData 仍是舊 UV：**要重繪**（推定：停用再啟用，或 markForUpdateRenderData＋setTextureDirty）。有尖峰、漏一個就花圖 |

## 建議順序
1. 先量（10 分鐘）：包一層 `dynamicAtlasManager.packToDynamicAtlas`，按 `comp.node` 路徑累計 `frame.texture.width×height` 與 atlasCount，打 14 回合；戰報開／關各一次。
2. A（加 A2）。
3. 依量測把前幾名高頻 Label 改 B；只有 draw call 超標時才考慮 C。
4. D 僅作低記憶體機的保險；不建議 E／E2。

## 獨立覆核
(1)(2)(3) 成立：對照 3.8.8 原始碼與專案碼；未實機量測。
(4) A 有效但只擋「尚未轉換」的段落（overflow 須在首次掃描前設好，時序未實測）；副作用是其他 RESIZE_HEIGHT 段落也不合批。「收合 0」僅指 draw call，不代表收合時不吃圖集（已於②補正）。

## 更正（v64 實量，隊長量測，14 回合）
- 上面「首要嫌疑＝戰報」**不成立**（主因不是它）。實量：TallyCard 的 TroopCost 佔 18.2MB（重畫 1672 次）、EnemyThinking 的 ThinkingText 佔 15.8MB（172 次），兩者約九成。
- TroopCost 原被列為「低頻」也錯了：ui/components/TigerTallyComposite.ts 每次刷新卡面都 `troopsLabel.updateRenderData(true)`（字沒變也佔新格），卡面文字在同檔 :88 設為 BITMAP。
- ThinkingText：ui/components/EnemyThinkingComposite.ts:70 依經過時間改字。
- 修法方向（推定，未實測）：TroopCost 只在字變時才強制重算、或改 NONE；ThinkingText 改 NONE。
