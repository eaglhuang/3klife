<!-- doc_id: doc_other_4281 -->
# 戰場 QA 掛鉤使用說明（`?qaBattle=1`）

實作：`assets/scripts/core/systems/QaBattleHooks.ts`（輸入檢查、純邏輯）＋ `assets/scripts/battle/views/BattleScene.ts`（場景端 handlers）。
規則：網址沒有 `qaBattle=1`（或 `true`）就一個都不掛；掛鉤只走既有生成／表現路徑，不改戰鬥規則與數值。離場自動解除。

## 開啟方式
- Cocos Editor 網頁預覽：`http://localhost:7456/?qaBattle=1`（直接測 v13，不必打包）。
- 打包版：`http://<host>:<port>/?qaBattle=1`。打包版的掛鉤以該版建置時的程式碼為準（掛鉤晚於建置就不存在）。
- 無頭 Chrome 探測：等 `cc.director.getScene()` 內有 `ctrl.state` 的元件再呼叫；直式視窗會先出現「請把手機轉橫」提示，要點「仍要繼續」。

## 掛鉤一覽（全在 `window` 上，皆可用 `typeof window.__qaXxx === 'function'` 檢查）
| 掛鉤 | 用途 |
|---|---|
| `__qaSpawnArmies(plan?)` | 生成雙方部隊（缺省為預設陣容）；回 unitId 清單 |
| `__qaSpawnGeneral(side, generalId?)` | 放一名武將單位（`player`／`enemy`；id 如 `da-qiao`，格式 `[a-z0-9-]+`，缺省我方趙雲／敵方呂布）；回 unitId 或 null。**畫面一律用該陣營「主將」的素材**，要看該武將自己的外觀先 `__qaSetMainGeneral` |
| `__qaSetMainGeneral(side, generalId)` | 把該陣營主將換成指定武將（HP／SP 沿用）；回 `Promise<boolean>`。先設主將、再放單位 |
| `__qaListUnits()` | 列場上單位（id、陣營、武將、血量、路線、深度） |
| `__qaCastUnit(unitId)` / `__qaHitUnit(unitId, style?)` / `__qaKillUnit(unitId)` | 放招／受擊（style：slash thrust bow shield charge generic）／陣亡演出（部隊；武將單位走陣亡演出） |
| `__qaCastUltimate(generalId, faction?, effectKey?)` | 放奧義表現 |
| `__qaDefeatGeneral(unitId)` | 把武將單位真的打到陣亡（正式結算） |
| `__qaApplyBuffs(unitId, count)` / `__qaHealAllies(amount)` / `__qaCritHit(unitId, damage)` | 狀態、治療、暴擊 |
| `__qaForceDuel()` | 強制發起單挑（回 ok／battle-locked 等） |
| `__qaUseWeatherItem('wind-prayer'｜'rain-charm')` | 走正式道具流程 |
| `__qaSetFeatsOpen(bool)`／`__qaAppendLog(text)`／`__qaShowTurnTip(turn)`／`__qaAllyAidState()` | 戰功清單、戰報、早期提示、盟軍診斷 |
| `__qaBattleState()`／`__qaBattleUnits()`／`__qaForceVictory()`／`__qaForceDefeat()`／`__qaSetPlayerVitality(v)` | 場景層狀態與強制勝敗 |

## 實點新武將外觀（範例）
```js
await __qaSetMainGeneral('player', 'da-qiao');
await __qaSetMainGeneral('enemy', 'sima-yi');
const p = await __qaSpawnGeneral('player', 'da-qiao');
__qaCastUnit(p); __qaHitUnit(p); __qaDefeatGeneral(p);
```
- 該武將的 Spine 必須在目前執行環境的 resources 內（路徑 `spine/generals/<id 底線>/<同名>`，對照表 `UnitPresentationConfig.generals`）；沒有時 console 會警告 `[SpineMissing]` 並改用立繪站牌，`__qaCastUnit` 回 false。
- 新武將不用改掛鉤，只要對照表有條目且素材到位。

## 注意
- 回傳 `false`／`null` 多半是參數不合法、單位不存在、格子被佔或戰場未就緒，不會拋錯。
- 新增掛鉤時：名稱加進 `QA_BATTLE_HOOK_NAMES`、handler 介面與 `installQaBattleHooks` 做輸入檢查、`tests/QaBattleHooks.test.ts` 補測試，再更新本表。
- ⚠️ `?qaBattle=1` 是**暫存模式**（`ServiceLoader.useEphemeralStorage()`）：整個頁面工作階段不讀寫玩家存檔，存檔、開場信、新手引導、首年目標等旗標重載後都不會保留（IndexedDB 只會有 `sync.*`，沒有 `player.save`）。驗存檔／信件／引導類功能請改用不帶 `qaBattle` 的真實入口，否則會誤判成「旗標沒存」。
