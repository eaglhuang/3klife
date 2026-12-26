# 開局 7 歲少主：為什麼不能培育也不能出戰（12/26，B 線；只查不改）

基底 cloud/stack-1227-b。查證：讀碼＋暫時改一處用腳本實跑（真規則、記憶體存檔、只走服務層；**沒開畫面**，沒進倉庫）。

## ① 根因
少主建立時只有 `hiddenFlags: ['mystery-phase','seedling']`，**沒有 `status:'Mystery'`**（StarterSeedlingService.ts:160-196）。
- 開獎只認 `status === 'Mystery'`（Unveiling.ts:132）→ 永遠不開獎、沒有宿命。
- 培育要有宿命（NurtureService.ts `checkStart`：not-unveiled）。
- 出戰看到 `mystery-phase` 又沒畢業就擋（BattleRoster.ts:139-143：not-graduated）。

關於 `adoptSource`：名冊上的少主物件確實也沒有這個值（只有家族登記表有 `adoptSource:'starter'`），但它只影響學府候選名單（AcademyFlowController.ts:765），不是「永遠不能出戰」的原因；開獎選了宿命後本來就會進候選。

## 最小修法（一個檔）
Unveiling.ts `isUnveilingDue`：沒有 status、沒宿命、沒結業、旗標同時有 `seedling` 與 `mystery-phase` 的，也算該開獎。

```ts
const starterSeedling = general.status === undefined && !general.fate && !general.graduationRating
    && !!general.hiddenFlags?.includes('seedling') && !!general.hiddenFlags.includes('mystery-phase');
if (general.status !== CHILD_STATUS_MYSTERY && !starterSeedling) return false;
```

## ② 存檔與舊玩家
**不用動存檔欄位、不用升 SAVE_VERSION、不用搬資料。** 舊存檔的少主下一次過季就會開獎（開獎寫的 status、fate 是既有欄位），已經長到 17 歲的一樣救得回。（舊存檔這點是讀碼推論；腳本跑的是新局。）

## ③ 修好後的路徑
| 步驟 | 入口 | 實跑結果／查到什麼 |
|---|---|---|
| 1. 過一季開獎 | 大廳「推進一季」，有開獎提示（LobbyScene.ts:3349） | 實跑：7.25 歲開獎 |
| 2. 選宿命（順應／逆天） | 大廳「開獎・培育」（官階 1 即開）→ 兩顆鈕（LobbyScene.ts:3312-3313） | 實跑服務；按鈕讀碼 |
| 3. 培育開場 | 同畫面；要培育季（每 3 季一次）、入學令、**至少 1 位教官**（NurtureFlowController.ts:757 一帶；沒有時有「去教官池」引導與好友借用） | 實跑：第一次被 `wrong-season-mode` 擋一季；**新帳號實際拿不拿得到教官沒查到底** |
| 4. 培育 36 回合 | 同畫面，不耗季 | 實跑服務（沒帶教官） |
| 5. 畢業 | 同畫面 | 實跑：評價 C |
| 6. 出戰 | 出征編組 | 實跑：`checkDeployable` 沒有任何阻擋 |

實跑結果：第 2 季、**7.5 歲**就能上戰場。

## 要裁定
出戰沒有年齡限制（親生子 5 歲畢業同樣能上）。修好這個洞，少主開局約半年後就能出戰；要不要設最低出戰年齡。
