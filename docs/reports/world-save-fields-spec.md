# 存檔格式定稿：天下唯一真相（給 Duet 看）

狀態：**Duet 已看過（12/27 09:17），改完下列幾點即可接線**。大地圖總開關預設關（等 Duet 的伺服器那包部署後才開）、`SAVE_VERSION` 不動。底：`cloud/stack-1228-b` a2d8f434e2。
取代 `world-save-fields-request.md` 的技術內容（白話說明仍以那份為準）。

## 一、欄位總表

七個新的**選填頂層欄位**，不改任何既有欄位的意思與格式，不升 `SAVE_VERSION`（不需要遷移步驟）。

| 欄位 | 型別 | 上限 | 分片鍵 | 上傳型別 |
|---|---|---|---|---|
| `worldCities` | `Record<城id, {ownerId, garrison}>` | 61 城 | `world_cities` | object |
| `worldWars` | `WorldWar[]` | 60 筆 | `world_wars` | array |
| `worldPacts` | `WorldPact[]` | 105 組 | `world_pacts` | array |
| `worldLordPlans` | `Record<勢力id, WorldLordPlan>` | 16 | `world_lord_plans` | object |
| `worldOfficers` | `Record<武將id, WorldOfficer>` | 200 | `world_officers` | object |
| `worldRulers` | `Record<勢力id, {rulerId, successions}>` | 16 | `world_rulers` | object |
| `pendingAcademyYearSeasons`（B 線用） | 整數 0～4 | — | `academy_year` | number |

```ts
WorldWar = {
  warId, attackerId, defenderId, cityId, startSeason, attackerTroops,
  officerIds: string[],                                  // ≤3
  allies: { lordId, side: 'attacker'|'defender', troops }[],  // ≤4
  rounds: { season, attackerLoss, defenderLoss }[],      // ≤8，留最新
  endSeason?, outcome?: 'captured'|'repelled'|'withdrawn'|'peace'|'lordFell'
}
WorldPact = { a, b, relation /* -100～100 */, alliedUntil, truceUntil,
  grudgeA, grudgeB /* 0～100 */,
  envoySeason? /* 上次派密使的季 */, envoyCount? /* 累計次數，≤99 */ }   // a < b，不含玩家
WorldLordPlan = { policy: 'rest'|'prepare'|'expand'|'hold'|'ally'|'revenge',
  lastOrders: { kind, targetLordId?, targetCityId?, outcome: 'done'|'failed'|'rejected' }[],  // ≤3
  restUntil, lastWarSeason /* 沒打過 -1 */, fatigue /* 0～100 */ }
WorldOfficer = { status: 'envoy'|'marching'|'captive'|'wounded'|'dead', withLordId?, untilSeason? }  // 在家的不記
```

勢力 id 同 `rivals`；玩家是 `player`，無主是空字串。
`envoySeason`／`envoyCount` 是這次新增的（選填，沒派過就沒有）：密使要做到「同一對象每 4 季最多一次、加好感遞減」，得記在兩家關係上。型別在諸侯調校補丁。

## 二、讀檔整理規則（新檔 `WorldTruthSave.ts`，每欄一支 normalize）

- 整欄型別不對：當作沒有這欄（目前實作不記警告），**不讓整份存檔讀取失敗**。
- 單筆壞掉（id 不是非空字串、超過 40 字、列舉值不認得、數字不是有限整數）：丟那一筆。
- 數字超界夾回範圍；兵、季不得為負（`lastWarSeason`、`envoySeason` 允許 -1）。
- 進行中的戰事指向 `worldCities` 裡沒有的城：下次結算時以 `withdrawn` 結束，不讓換季中斷。
- 超過上限：`worldWars` 保留全部進行中的，再放最晚結束的；其他照原順序截掉（不重排）。
- 鍵名 `__proto__`、`constructor`、`prototype` 一律丟。
- **大地圖總開關打開後，七欄一律寫出、不省略**：六欄清空時寫 `{}`／`[]`，學府年數寫 `0`。缺欄只代表「舊版不認得」（伺服器對缺欄會保留舊值，省略會把剛清掉的資料救回來）。
- 讀檔：型別正確的空物件、空陣列、`0` 原樣保留。`worldCities` 是空物件等同「還沒發過歸屬」，換季時照 §五補。
- 開關關著：舊檔沒有的欄位不產生；讀到的照樣寫回。
- `envoySeason`、`envoyCount`：沒派過密使就不寫，不用 -1。
- `pendingAcademyYearSeasons`：非整數、負數視為缺欄；>4 夾成 4。

## 三、要改的地方

| 檔案 | 做什麼 |
|---|---|
| `PlayerSaveService.ts` | 快照型別、寫出、`validatePlayerSaveSnapshot` 整理、`KNOWN_SAVE_ROOTS` 七個名字 |
| `BSaveSlicer.ts` | `B_FIXED_SLICES` 加七片（一欄一片）**再加 `rivals` 一片**（伺服器要核對戰事兩邊兵力），`B_SLICE_OWNERSHIP` 全部 `mirror` |
| `server/schema/sync06-patch-whitelist.ts` | `SYNC_PATCH_ROOT_KEYS` 與 `SYNC_ROOT_KEY_KINDS` 各加七項 |
| `RivalNations.ts` | `normalizeRivalWorld` 帶回 `rejoinBlockedUntil`（選填非負整數）。舊問題：毀約冷卻存檔再讀就消失 |

「缺了就保留」清單（#5416）目前不在這條堆疊上，由 Duet 的伺服器那包處理；七片要列進去。

順序：**伺服器先部署**（白名單與 `server-cf` 的分片程式是同一份原始碼），再出新客戶端。
舊伺服器收到不認得的差異路徑會拒收；舊版 `mergeBSave` 遇到不認得的分片鍵會略過。

接線補丁另外動到（寫補丁時查到的）：

| 檔案 | 做什麼 |
|---|---|
| `SyncDeltaDefer.ts` | 七欄列入 `NEW_SAVE_ROOTS`，天下六欄同一組：舊伺服器拒收時整組延後，其他進度照送 |
| `GameSession.ts` | 天下大亂重排勢力時清掉天下六欄 |

## 四、體積實測（假資料 `JSON.stringify` 位元組）

| 欄位 | 一般 | 上限 |
|---|---|---|
| worldCities | 3,362 | 3,362 |
| worldWars | 11,705 | 55,805 |
| worldPacts | 約 5,940 | 約 15,560 |
| worldLordPlans | 5,596 | 6,394 |
| worldOfficers | 2,059 | 16,509 |
| worldRulers | 809 | 925 |
| **合計** | **約 29,500** | **約 98,600** |

「一般」＝61 城、25 場仗（各 3 次經過、1 盟軍）、40 組關係、25 位不在家武將。
`worldPacts` 兩列是原實測值加上新的兩個子欄位（每組約 33 位元組）推算，其餘是實測。
單一分片上限 256 KB，最大的一片約 56 KB。遊戲另留一份備份，占用約兩倍。整份存檔原本多大沒有量。

## 五、舊存檔怎麼補

1. 只在大地圖總開關打開時補、寫；開關關著時完全不產生這些欄位（讀到了照樣保留）。
2. 沒有 `worldCities`（或空物件）：照 `world-city-start-owner.v1.json` 發歸屬；玩家的城用 `playerCities`（依出身州，含 `seatChanges`）；已滅亡勢力的城給無主。守軍＝該勢力總兵的六成（`floor(總兵×6÷10)`）平均分給牠所有城，餘數照城 id 字母順序從第一座起每座補 1；總兵不變。（六成這個數值仍待企劃或使用者定。）
3. 沒有其他五欄：視為空；君主取名冊第一位在世者。
4. 欄位一旦寫入就以它為準，不重補；以前演出過的假戰事不補。
5. 沒有 `pendingAcademyYearSeasons`：0，不補結算。
6. 舊版程式讀到新檔：不認得的頂層欄位原樣保留、存回去（`unknownSaveFields`）。舊版玩過的季數不會動天下資料，回新版後從原狀接著算。

## 五之二、玩家打下的城

- 征伐或守城得勝且 `territoryGained` 時，同一刻改一座城的主人為 `player`（守軍記 0），和換季、`gameTime` 寫在同一份存檔；**城主變更數＝攻下數**。
- 選哪一座：該勢力在 `worldCities` 裡的城，和玩家任一城相鄰者優先，其次照城 id 字母順序。
- 結果帶 `cityId`：寫在該場自動戰果快照的 `tileState.cityId`。
- 例外：勢力的「領地數」和實際城數是兩套數字，若該勢力在城主表上已沒有城，這一場沒有 `cityId` 可寫。

## 五之三、諸侯命令單

- 局勢分級由一支共用函式 `lordBucketKey` 算，帶版本號（寫在鍵開頭）。
- 命令種類是代號；目標只能是可選命令清單裡的編號（`optionId`），執行層照清單核對。
- 每張命令單記：季、諸侯代號、局勢單雜湊與格式版本、腦袋來源與版本、規則版號、亂數種子（存檔種子、季、諸侯代號算得出來，不另存）。命令單本身不進存檔。

## 六、唯一來源

| 資料 | 只放在 |
|---|---|
| 城的主人、守軍 | `worldCities` |
| 他國領地數 | 仍用 `rivals.territories`，換季只加減諸侯之間的得失（玩家征伐的領地數由既有戰果扣、城主另改 `worldCities`，兩套數字不互相推算） |
| 他國總兵、金、糧、名冊、對玩家邦交 | 既有 `rivals`，不複製 |
| 諸侯彼此關係 | `worldPacts` |

換季結算的結果要和 `gameTime` 寫在**同一份快照**，中途關掉才不會重複結算。

## 七、測試清單

1. 舊檔（七欄都沒有）讀得進來；開關關著寫回去不多任何欄位。
2. 開關開著：舊檔補出歸屬，各勢力總兵不變；補第二次結果不變。
3. 七欄寫出再讀回逐欄相同。
4. 壞資料：整欄型別錯、單筆缺 id、未知列舉、負數、超上限、危險鍵名，都不丟例外。
5. 舊版保留：把七欄當未知欄位走一趟，內容不變。
6. 分片：切開再合併與原檔相同；七片各自獨立；每片 ≤256 KB（用上限假資料）。
7. 白名單：`SYNC_PATCH_ROOT_KEYS`、型別表、`PlayerSaveSnapshot` 三者一致；差異上傳路徑通過驗證、型別錯的被拒。
8. `rejoinBlockedUntil` 存檔再讀仍在。
9. 上限假資料的整份存檔仍在匯出上限（8M 字元）內。

## 八、Duet 回覆（已定）

1. 一欄一片（七片）可以。
2. `rivals` 加一片（mirror）。
3. 守軍分配比例是平衡數值，Duet 不裁；總兵不變、餘數分法寫死即可。
4. B 線兩點可接受；學府年數和該季結果**必須**同一份存檔。
5. 玩家打下的城：客戶端結算寫入並指定 `cityId`；伺服器先記異常、不拒收。

## 接線缺口

- 和玩家結盟的勢力仍可能被其他諸侯攻打、滅掉，盟約直接解除，只有滅國通知。
- 諸侯滅國通知已接上；諸侯之間的開戰、攻城、結盟還沒有通知。
- 玩家打掉某勢力在城主表上的最後一座城時，`rivals` 一併判滅亡並發滅國通知（大地圖總開關打開才做；城主表缺欄或為空時不判）。
- 仍有缺口：`rivals.territories` 比城數少的勢力（開局多數如此，例如呂布領地 1、城 6），領地數歸零後 `territoryGained` 恆為否，玩家拿不到剩下的城，也就滅不掉牠。要改哪一套數字，待定。
- 開關開→關：七欄原樣保留但不更新，關著期間打下的領地不會補改城主；再打開時沿用舊的城主與戰事（只有已滅亡勢力的部分會清掉）。開關正式打開後若要能回頭關，需另定補法。

## 已知未做（1228-b）

- 開關開→關→開：七欄原樣保留但不更新；關著期間打下的領地不補改城主，「城主變更數＝攻下數」只在開關一直開著時成立。
- 玩家攻下紀錄的 `officerIds` 是空的（`GameSession` 沒把出戰武將傳給 `captureForPlayer`）。
- 命令單有記每家的亂數種子，但執行層仍用整季一個種子。
- 玩家戰鬥只扣他國總兵，不扣各城守軍（需求已提出，尚未實作）。
