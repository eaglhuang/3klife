# 情報戰接線設計（給本機照做，2026-12-26）

行號以起點提交 `bc8e6a0dc6` 為準，合併前本機若改過這些檔要重新對。本文只是設計，沒有改任何遊戲程式。`intel/` 的行號與簽名以 `cloud/B-intel` 的 `2e99a4676` 起為準。
簡寫：`GS`＝`assets/scripts/core/managers/GameSession.ts`、`LS`＝`assets/scripts/ui/scenes/LobbyScene.ts`、`PSS`＝`assets/scripts/core/services/PlayerSaveService.ts`。

## 開工前要先定的事

1. **計的效果在戰場上做什麼，還沒有設計。** `intel/` 只算出「誰中了、幾成效果」。我方現有場景戰法靠改 `battleTactic`（`LS:11839`）生效；敵方用計沒有對應做法，要改戰鬥規則。**下面的行數估計不含這一塊。**
2. **和現有場景戰法怎麼併。** 現在 `LS:11806 _resolveSceneGambit` → `GS:7591 resolvePendingSceneGambit` 自己擲骰（預設 `Math.random`，不能重演）。兩套並存會變成我方一場兩計。建議：接上情報戰後，pending 的場景戰法改當我方的指定計，由情報戰判定。併的時候要保住現有行為：出征編制的勾選（`SortieSetupController.ts:361`、`:621`，`GS:7577`；沒勾就不判定、不用掉）、智力或情報未達門檻時保留到下一場（`GS:7596`）、擲過骰才清掉並存檔（`GS:7597-7598`）。另外要定：指定的計在這場地形用不了時怎麼辦（建議保留不用掉）。
3. **情報值是全域一個數。** `GS:5159 intel` 只有俘虜每季產出（`GS:9093`），不分對手。`intel/` 原意是「對這個對手的情報」。建議先用全域值。
4. **敵方軍師沒有資料。** `EncounterConfig.enemyStrategistId`（`assets/scripts/shared/BattleEntryParams.ts:28`）已有欄位，`encounters.json` 沒有任何一關填。不填就沒有「猜對方有沒有軍師」這回事。
5. **敵方性格沒有資料。** `styleId` 吃 `cautious`／`steady`／`bold`，目前沒有任何關卡或武將欄位提供。不傳就是穩健；要分性格得先定資料放哪。
6. **玩家的「破解／將計就計」沒有操作介面。** `answerIntelWar` 目前沒有任何呼叫端。`resolveIntelWar` 回傳 `awaiting` 時要有一個選擇畫面（建議放在 `LS:11768 _startBattle`、組參數之前），選完才能進戰場。這塊畫面的行數**不含在估計內**。
7. **固定戰法的關卡。** 12 關裡 8 關有非一般的固定 `battleTactic`（含攻城），`LS:11839` 會直接用它。這些關要不要再疊情報戰的計，要定案。

## ① 「以前交手看過的軍師」

指的是**敵方看過玩家的軍師**，給敵方 AI 估勝算用。

| 項目 | 建議 |
|---|---|
| 記什麼 | 每個敵方主將一筆：`{ strategistInt: 數字或 null, season: 寫入時的累計季數 }`。null＝看過而且沒帶軍師 |
| 鍵 | **實際開戰的敵將 id**（戰場參數 `enemyGeneralId`）。年末守城會在 `LS:8434-8438` 換成來犯武將，不能只讀 `encounter.enemyGeneralId`。要改成「同一勢力共享」是玩法決定 |
| 何時寫 | 戰鬥**結算**時（`GS:10194 recordBattle`），勝敗都寫。撤退走敗北結算（`BattleUIBridge.ts:2246`），也會寫。阿米免費重打戰敗在 `BattleUIBridge.ts:2704` 就返回、不呼叫 `recordBattle`，建議照舊不寫。中途關掉遊戲不寫。極速決戰（`offBoard`）沒有用計，不寫 |
| 寫什麼值 | 當場參謀官當時的智力，存數字不存武將。要用 `GS:8370 getSortieSupportSummary(主將).strategist` 取（`GS:8374-8379` 會濾掉不合格的人選），不要直接讀 `_sortieSupport.strategistUid`。**在 `recordBattle` 一開頭、名冊有任何變動之前讀**，否則軍師可能因陣亡、被俘、精力不足被濾掉，錯記成「沒帶軍師」。敵將 id 是空的就不寫。智力尺度見 ③ |
| 換軍師後 | 不立刻更新。下次和同一敵將結算時覆蓋。玩家故意先帶笨軍師再換人，算合法的戰術 |
| 保存多久 | 建議超過 8 季（兩年）沒交手就當沒看過。8 是暫定值，讀取時判斷即可 |
| 筆數 | 最多等於敵將數（武將表 274 人），不必清理 |

## ② 要不要新存檔欄位（總PM 決定）

| 案 | 做法 | 好處 | 代價 |
|---|---|---|---|
| **甲：有欄位（建議）** | 新增選填欄位 `seenStrategists` | 讀檔後敵方仍記得；行為可重現 | 約 3 個檔、30 行上下。照現有慣例，選填欄位不升版號（`SAVE_VERSION_LATEST`，`core/storage/SaveVersion.ts:16`） |
| 乙一：只放記憶體 | 存在 `GS` 私有變數 | 不動存檔 | 重開遊戲就忘；玩家可靠重開洗掉敵方記憶 |
| 乙二：完全不用 | 永遠傳 `'unseen'` | 零改動 | 敵方一律假設軍師智力 70；「看過才知道」等於沒做 |

甲案要改的地方（照 `pendingSceneGambit` 的寫法）：

| 位置 | 做什麼 | 約幾行 |
|---|---|---|
| `PSS:196` 起的 `PlayerSaveSnapshot`（範本 `:365`） | 加型別 | 2 |
| `PSS:984` 附近的驗證 | 加正規化；漏了欄位存檔時會被丟掉 | 6 |
| `GS` 私有欄位、`startNewGame` 重置（範本 `:1347`、`:5027`） | 宣告與清空 | 3 |
| `GS:10998`、`:11044` | 寫進快照（`Pick` 型別兩處） | 4 |
| `GS:11110` 附近 | 讀檔還原 | 1 |
| `GS:10194 recordBattle` | 寫入這一筆。敵將 id 已有現成參數 `encounterEnemyGeneralId`（`GS:920`，`BattleUIBridge.ts:2740` 已傳），不用加。新增一個「有變動」旗標並放進 `GS:10281` 的存檔條件，否則沒有可結算武將時會漏存 | 10 |
| `server/schema/sync06-patch-whitelist.ts:111`、`:343` | 白名單兩處；`tests/ServerSchemaSync06.test.ts` 會比對 | 2 |

六表映射（`PSS:1187`）：`PlayerSaveService.ts` 裡沒有為 `pendingSceneGambit` 另寫映射，推測新欄位也不用；沒有實測。

## ③ 要呼叫哪些現有流程

建議先新增一個接線模組 `core/systems/intel/IntelWarSession.ts`（約 80 行），其他地方只呼叫它。它負責組輸入、讀一次 `observed`、同時回傳提醒與指令。

**智力一律用百分制。** 存檔裡有三種尺度（`core/systems/StatLayers.ts:5-8`，學府畢業生是 0～500），情報戰只擋負數，給錯不會報錯。主將、軍師、敵將、`seenStrategists`、世界基準都用現行場景戰法的換算 `percentStatOf`（`GS:7595`）。`getSortieSupportSummary` 回的是戰鬥值複本，只拿它的 id，回名冊取原始資料再換算。

兩邊兵種都整理成「兵種 → 數量」再填 `field.troops`（缺了會丟錯）。我方算的是手牌張數，敵方算的是開場隊數，兩邊單位不同；`intel/` 用兵種做挑計與倍率時是看占比，接線時照這個定義即可。接線模組在 `core/`，不要反過來匯入 `battle/views/`：由大廳算好兵種清單傳進去。

| 輸入 | 來源 |
|---|---|
| 天氣 | `LS:7734 _resolveEncounterWeather` |
| 地形格數 | `encounter.terrain` 經 `terrainCountsOf` |
| 攻守方 | `siegeDefenderOf(encounter.battleKind)`（`BattleScene.ts:355`）；只有守城戰改守方（主線 `_startBattle` 不會遇到，守城走 `LS:8432`） |
| 我方兵種 | **手牌虎符的兵種**：`buildBattleHandLoadout(session.deck, 主將id, session.tallyCards).cards` 各張的 `unitType`（`battle/views/BattleSceneLoader.ts:544`，手牌上限 4 張）。大廳已有同樣呼叫（`ui/scenes/lobby/LobbySortieSetup.ts:266`）。戰場上點手牌才決定部署兵種（`ui/components/DeployComposite.ts:483`、`:510` → `:721 tryDeployTroop`）。`deck` 是空的或沒有有效卡時退回預設 4 張（`BattleSceneLoader.ts:584`）。城兵（`cityTroops`）只是兵源數量，**不決定兵種** |
| 敵方兵種 | `encounter.enemyInitialDeployment`（目前 12 關都有填，出現步、槍、盾、弓、騎、工兵），沒有時給空物件（兵種倍率當 1）；戰中增援不算 |
| 雙方主將智力 | 大廳武將資料（`LS:11833`、`:11834` 的兩個 id）。用難度縮放**前**的值，戰場的 `eg` 是縮放後的 |
| 我方軍師 | `GS:8370 getSortieSupportSummary` 的 `strategist`（取 id 後照上面換算） |
| 敵方軍師 | `encounter.enemyStrategistId` 查武將表；沒填傳 `null`。現在每關都沒填 |
| 雙方情報 | 我方用 `GS:5159 intel`；敵方沒有來源，建議固定 50（暫定）。我方情報低於 30 時提醒一律是「虛實不明」，30～59 只說可能有計、不說是哪個，60 以上才講計名 |
| 敵方性格 | 沒有資料，見開工前第 5 點 |
| 世界智力基準 | `GS:5524 setGeneralTemplates` 注入的名單（`GS:1364`，私有、目前沒有讀取器）：要在 `GS` 加讀取器，或由大廳把自己手上的武將表傳給接線模組。沒有現成的「在世武將」清單，先用全部 |
| 種子 | 比照天氣用「年-季-關卡」雜湊成 32 位元整數。**不要**用 `session.randomSource()`，會改動其他結果 |

**我方指令**（`opponent` 參數必填）：有 pending 場景戰法時指定那一計，沒有時 `scheme: 'none'`。**不要直接用 `AUTO_COMMAND`**，否則玩家每場白拿一計。`response`：破解畫面做好前用 `'auto'`；做好後改成會回 `awaiting` 的填法。

**`rejected`：** 我方指定的計不能用時，`resolveIntelWar` 整輪退回（`IntelWar.ts:170-171`），敵方的計也沒判。接線模組要改用我方 `scheme: 'none'` 重跑一次，pending 保留。情報戰自己的 `intelRequired` 與現行場景戰法門檻是兩套，併的時候要擇一。

**只算一次：** 在 `_startBattle` 開偵查面板**之前**呼叫接線模組，把提醒傳進面板，指令留到組參數時用。

| 呼叫點 | 做什麼 | 約幾行 |
|---|---|---|
| `LS:7662 _askScoutBeforeSortie` → `ScoutPanelController` | 偵查面板顯示軍師提醒。面板沒有這個欄位（`ScoutPanelController.ts:22`、`:119`），要加欄位與標籤；`intelwar.*` 翻譯鍵還沒併進四語檔（在 `i18n-requests/`）；`{0}` 用 `SCHEME_NAME_KEYS` 代入；要加參數分辨極速決戰 | 25 |
| `LS:11768 _startBattle`，開面板前 | 呼叫接線模組 | 15 |
| `shared/BattleEntryParams.ts` 的 `IBattleEntryParams` | 帶情報戰結果進戰場；重開（`BattleSceneFlow.ts:68`）沿用同一份 | 4 |
| `battle/views/BattleUIBridge.ts:2695 _settleRosterBattle`（`:2751` 呼叫 `recordBattle`） | 敵將 id 已經有傳，不用改 | 0 |
| `LS:1953` 極速決戰 | 不進戰場（`LS:1970` 直接算勝負），沒有敵計。但它會走 `_askScoutBeforeSortie`（`LS:1954`），偵查面板在這條路**不可**顯示軍師提醒 | 3 |
| `LS:4251`、`:8432` | 直接組參數進戰場，不經場景戰法。要不要有敵計請定案。`8432` 是年末守城（我方守方只在這條），接的話敵將智力與 id 要用 `knownInvader` | 0 或各 3 |

種子的限制：同一季重打同一關，骰子完全相同。玩家看過結果後重開、改選「破解／將計就計」，等於偷看到骰子。要擋需要另存嘗試次數（再多一個欄位）。單機遊戲的玩家端本來就算得出所有結果，「種子不下發」只在伺服器判定時做得到。

重演：`observed` 是算不回來的輸入，做排行重演時要和指令一起記進 `shared/battle/BattleInputLog.ts`。

## ④ `resolveAgainstEnemyAi` 和 `enemyAiWarning` 的 `observed` 不一致

`observed` 已改為**必填**（沒看過明寫 `'unseen'`），漏傳會編譯失敗，執行時傳 `undefined`、`null` 也會丟錯。簽名：`enemyAiWarning(input, side, observed, styleId?, …)`、`resolveAgainstEnemyAi(input, side, opponent, observed, styleId?, …)`。

編譯器擋不到的是**一邊給紀錄、一邊寫 `'unseen'`**。結果是**軍師的提醒講一件事，敵人做另一件事**。實測（敵看過玩家軍師 95，穩健性格，每組 1 萬場）：

| 我方主將／敵主將 | 只有一邊給紀錄時，提醒與實際不符 |
|---|---|
| 60／75、70／75 | 約九成 |
| 60／85、70／85、80 或 90 對 75／85 | 0% |

只在「看過」足以改變出手決定時出錯，所以很容易測不到。擋法：

1. 接線模組只讀一次 `observed`，一次回傳提醒與指令。
2. 測試（走接線模組，不是直接呼叫兩個函式）：已記錄軍師 95、穩健、我方情報 60 以上、晴天平原、雙方各 2 隊長槍兵，各跑 500 個種子，斷言 `(warning.scheme ?? 'none') === commands.foe.scheme`。要跑兩組：我方 60／敵 75（敵方看過就不出手，兩邊不一致會抓到約九成）、我方 60／敵 85（敵方九成出手，確認計名對得上）。只寫 `warning.scheme === commands.foe.scheme` 會在敵方不出手時誤判失敗，因為提醒這時沒有 `scheme` 欄位。
3. 掃描測試：除了 `core/systems/intel/` 和 `tests/`，任何檔案不得匯入 `enemyAiWarning`、`resolveAgainstEnemyAi`、`strategistWarning`。
4. 編譯期：必填已完成。跑 `npx tsc -p tsconfig.test.json --noEmit` 即可擋漏傳。

## ⑤ 新手前幾場要不要關閉敵方用計

建議**要**。用計的反饋（識破、將計就計、士氣）一次太多，新手會以為輸得沒道理。

| 階段 | 敵方 | 判斷方式（都不用新欄位） |
|---|---|---|
| 教學戰 | 不用計、不提醒、不記錄 | `isTutorialBattle`（`BattleEntryParams.ts:242`）；現有場景戰法也是教學戰不判定 |
| 已通關少於 2 關 | 同上 | `GS:10211 clearedBefore`（加入本場**之前**的數） |
| 已通關 2～3 關 | 謹慎性格 | 開戰時 `GS:1641 clearedStageIds.length` |
| 之後 | 依敵將性格，預設穩健 | — |

2 和 4 是暫定值。主線只有 6 關，門檻訂太高會幾乎到不了「之後」。約 6 行寫在接線模組，另加記錄閘門。

「不記錄」要做在寫入那一步（`GS:10194 recordBattle`），只關掉敵方用計仍會照寫。那裡**不能讀 `clearedStageIds`**：方法開頭 `GS:10212-10214` 已把本場勝利的關卡加進去，要用 `clearedBefore`。

關閉期間**整段不顯示軍師提醒**，不要顯示「看不出敵方有計」，那會讓玩家以為是情報結果。

## 行數合計

不含戰場效果、破解／將計就計畫面、場景戰法合併、四語翻譯：新檔約 90 行，改現有檔約 80～90 行（甲案），另加測試。乙一約少 20 行。行數是估計，沒有實際寫過。
