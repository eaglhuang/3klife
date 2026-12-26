# 存檔欄位申請書：天下只有一份真相

**狀態：待使用者同意。同意前不動存檔。**　給使用者與 Duet。

## 白話版（一頁）

**現在的問題**：大地圖上看到的「某諸侯攻下某城」是演給你看的，存檔裡什麼都沒變。下一季重新擲一次，城還是原來的主人。
原因是存檔沒有地方記「這座城現在是誰的」「哪兩家正在打仗」。

**想請你同意的事**：在存檔裡多記六樣東西。

| 記什麼 | 有了它，你會看到 |
|---|---|
| 每座城是誰的、守多少兵 | 城被打下來就真的換主人，下一季還是 |
| 正在打和打過的仗 | 仗可以打好幾季、可以退兵、可以僵持 |
| 諸侯彼此的交情、盟約、停戰、舊仇 | 結盟是真的，結過仇的會記得 |
| 每位諸侯上一季做了什麼、要不要休養 | 打完仗會喘口氣，不會每季亂打 |
| 別國武將在出使、被俘、受傷或陣亡 | 同一個人不會同時出現在兩個地方 |
| 每家現在的君主是誰 | 君主陣亡會有人接，接不了就滅國 |

**代價**：存檔變大約 28 KB（一般情況），最壞約 95 KB。遊戲另留一份備份，占用約兩倍。
**舊存檔**：可以照常讀。讀到沒有這些資料的舊檔，就照開局表發一份起始歸屬；以前演過的假戰事不會補（它們本來就沒發生）。
**退回舊版**：舊版不認得這六項，但會原樣保留、存檔時帶回去，不會洗掉。
**不同意的話**：只能停掉假演出、改播真的結算（外交、送禮、你打贏打輸），做不到城主轉移和跨季戰爭。

## 技術內容

### 一、做法（六組一致）
- 六個**新的選填頂層欄位**；不改任何既有欄位的意思與格式。
- 自己的整理函式（分片）：新檔 `WorldTruthSave.ts`，每組一支 `normalize…`，壞資料丟掉、超過上限裁掉。
- 保留清單：六個名字列進 `PlayerSaveService.ts` 的 `KNOWN_SAVE_ROOTS`。舊版靠 `unknownSaveFields` 原樣帶回。
- 差異上傳白名單：列進 `server/schema/sync06-patch-whitelist.ts` 的 `SYNC_PATCH_ROOT_KEYS` 與型別表（`worldWars`、`worldPacts` 是陣列，其餘物件）。**伺服器要先部署**，否則新客戶端的差異上傳會被拒。
- `SAVE_VERSION`：只加選填欄位，不需要遷移步驟；要不要升號由隊長定。

### 二、欄位型別
定義在 `assets/scripts/shared/lords/WorldTruth.ts`（本次新檔，只有型別與上限，沒接存檔）。

| 欄位 | 型別 | 上限 |
|---|---|---|
| `worldCities` | `Record<城id, { ownerId: string; garrison: number }>` | 61（地圖全部城） |
| `worldWars` | `{ warId, attackerId, defenderId, cityId, startSeason, attackerTroops, officerIds[], allies[{lordId, side, troops}], rounds[{season, attackerLoss, defenderLoss}], endSeason?, outcome? }[]` | 60 筆（超過先丟最早結束的）；每筆 8 次經過、4 盟軍、3 武將 |
| `worldPacts` | `{ a, b, relation, alliedUntil, truceUntil, grudgeA, grudgeB }[]` | 105（15 家兩兩） |
| `worldLordPlans` | `Record<勢力id, { policy, lastOrders[≤3], restUntil, lastWarSeason, fatigue }>` | 16 |
| `worldOfficers` | `Record<武將id, { status: envoy│marching│captive│wounded│dead; withLordId?; untilSeason? }>`（在家的不記） | 200 |
| `worldRulers` | `Record<勢力id, { rulerId: string; successions: number }>` | 16 |

`outcome`：`captured`／`repelled`／`withdrawn`／`peace`／`lordFell`。勢力 id 用 `rivals` 同一套，玩家是 `player`，無主是空字串。

### 三、誰是唯一來源（避免又有兩份）
| 資料 | 唯一放在 | 說明 |
|---|---|---|
| 城的主人、守軍 | `worldCities` | 勢力圖、城卡、榜單都改讀它 |
| 他國總兵、金、糧、武將名冊、對玩家邦交 | 既有 `rivals` | 不搬、不複製；守軍與出征兵是總兵的一部分 |
| 諸侯彼此關係 | `worldPacts` | 不含玩家 |
| `hallMapOwners`、`rivals.nations[].territories` | 改成由 `worldCities` 推算 | 欄位保留給舊版 |

### 四、體積（假資料序列化實測，位元組）
| 欄位 | 一般 | 上限 |
|---|---|---|
| worldCities | 3,362 | 3,362 |
| worldWars | 11,705 | 55,805 |
| worldPacts | 4,616 | 12,091 |
| worldLordPlans | 5,596 | 6,394 |
| worldOfficers | 2,059 | 16,509 |
| worldRulers | 809 | 925 |
| **合計** | **28,147** | **95,086** |

「一般」＝61 城、25 場仗（各 3 次經過、1 盟軍）、40 組關係、25 位不在家武將。沒有量整份存檔原本多大。
差異上傳以欄位整個替換時，換季最多重送一次約 95 KB。

### 五、舊存檔怎麼補
1. 沒有 `worldCities`：照 `world-city-start-owner.v1.json` 依玩家根據地發歸屬；已滅亡勢力的城給無主；守軍從該勢力總兵分出（總兵不變）。
2. 其他五項：空的；君主取名冊第一位。
3. 只補一次；欄位一旦寫入就以它為準。
4. 要一起決定：**玩家起始的城**用開局表的 `playerCities`（現在存檔的 `territories` 是據點經營用，不是地圖城）；他國 `territories` 數字改由城數推算後，國力排行的平衡要重看。

### 六、順帶一件舊問題（本次只記錄，不改）
毀約後的重盟冷卻 `rejoinBlockedUntil`：`RivalNations.ts` 寫入後，`normalizeRivalWorld` 沒帶回，存檔再讀冷卻就消失。
修法是在 `rivals` 的整理函式多帶一個既有欄位，不新增頂層欄位；因為動到存檔讀寫，請一併核可。
