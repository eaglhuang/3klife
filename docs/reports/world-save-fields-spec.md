# 存檔格式定稿：天下唯一真相（給 Duet 看）

狀態：使用者已同意加欄位；**Duet 看過格式前不動存檔**。底：`cloud/stack-1228-a`。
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
| `pendingAcademyYearSeasons`（B 線用） | 整數 1～4 | — | `academy_year` | number |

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

- 整欄型別不對：當作沒有這欄，記警告，**不讓整份存檔讀取失敗**。
- 單筆壞掉（id 不是非空字串、超過 40 字、列舉值不認得、數字不是有限整數）：丟那一筆。
- 數字超界夾回範圍；兵、季不得為負（`lastWarSeason`、`envoySeason` 允許 -1）。
- 超過上限：`worldWars` 保留全部進行中的，再放最晚結束的；其他照原順序截掉（不重排）。
- 鍵名 `__proto__`、`constructor`、`prototype` 一律丟。
- 空物件、空陣列不寫進存檔。
- `pendingAcademyYearSeasons`：非整數、≤0、缺欄＝0（不寫）；>4 夾成 4。細節見 B 線 `save-field-academy-year.md`。

## 三、要改的地方

| 檔案 | 做什麼 |
|---|---|
| `PlayerSaveService.ts` | 快照型別、寫出、`validatePlayerSaveSnapshot` 整理、`KNOWN_SAVE_ROOTS` 七個名字 |
| `BSaveSlicer.ts` | `B_FIXED_SLICES` 加七片（一欄一片），`B_SLICE_OWNERSHIP` 全部 `mirror` |
| `server/schema/sync06-patch-whitelist.ts` | `SYNC_PATCH_ROOT_KEYS` 與 `SYNC_ROOT_KEY_KINDS` 各加七項 |
| `RivalNations.ts` | `normalizeRivalWorld` 帶回 `rejoinBlockedUntil`（選填非負整數）。舊問題：毀約冷卻存檔再讀就消失 |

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
2. 沒有 `worldCities`：照 `world-city-start-owner.v1.json` 發歸屬；玩家的城用 `playerCities`（依出身州，含 `seatChanges`）；已滅亡勢力的城給無主。守軍從該勢力總兵分出，總兵不變。
3. 沒有其他五欄：視為空；君主取名冊第一位在世者。
4. 欄位一旦寫入就以它為準，不重補；以前演出過的假戰事不補。
5. 沒有 `pendingAcademyYearSeasons`：0，不補結算。
6. 舊版程式讀到新檔：不認得的頂層欄位原樣保留、存回去（`unknownSaveFields`）。舊版玩過的季數不會動天下資料，回新版後從原狀接著算。

## 六、唯一來源

| 資料 | 只放在 |
|---|---|
| 城的主人、守軍 | `worldCities` |
| 他國領地數 | 仍用 `rivals.territories`，換季只加減諸侯之間的得失（玩家征伐還不會改 `worldCities`，全部改由它推算會蓋掉玩家打下的結果） |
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

## 八、要 Duet 看的

1. 一欄一片（七片）可否，還是六個世界欄位併一片。
2. `rivals` 目前不在任何分片裡，伺服器端只有天下資料、沒有他國兵糧。這次要不要一起加片？
3. 第五節第 2 點：守軍分配比例先用「總兵的六成平均分到各城」，可否。
4. B 線的兩點（舊版玩過幾季後仍補結算；與該季結果同一筆存檔）。

## 接線缺口（給 Duet 知道；接線補丁沒做）

- **玩家打下的地不回寫 `worldCities`**：玩家征伐目前只改自己的領地清單與他國 `territories` 數字。所以存檔裡的城主表，和玩家實際打下的地可能對不上；要對上得讓征伐結果指定是哪一座城。
- 和玩家結盟的勢力仍可能被其他諸侯攻打、滅掉，盟約直接解除，只有滅國通知。
- 諸侯滅國通知已接上既有的滅國訊息與天下消息；諸侯之間的開戰、攻城、結盟還沒有通知。
