# P2／P3 介面與測試草稿（不接線、不進編譯；裁定後照此實作）

依賴：P0 `city-battle-encounter-r13`、P1 `sortie-outcome-r13`。`【裁n】`＝方案第五節的題號。

## P2 結算

```ts
/** 放進 RecordBattleOptions，比照 lordWar */
export interface CityWarBattle {
    readonly nationId: string;
    readonly cityId: string;          // 開戰時用 captureTargetCity 定下，結算不重挑
    readonly season: number;          // 開戰那一季
}
export interface CityWarResult {
    readonly won: boolean;
    readonly capturedCityId?: string;
    readonly goldReward: number;      // 來自 applySortieOutcome【裁1】
    readonly enemyLosses: number;
}
// GameSession（private，只由 recordBattle 呼叫）
_settleCityWar(battle: CityWarBattle | undefined, result: BattleResult): CityWarResult | null;
```

規則：`applySortieOutcome(world, nationId, result === 'player-win')` → `recordRivalCampaign` 那套（占城、世界事件、日誌、解母國牽掛）。
目標城已不屬於該國或該國已滅亡 → 回 null、什麼都不改。撤退／平手【裁5】。
`recordCampaignSortie` 在開戰前扣並存檔，結算不再扣。城戰不寫 `clearedStageIds`。
黃金：`recordBattle` 已有錢包 `wallet.grant`；城戰獎金併進同一次，沒綁錢包時併進 `_unpaidBattleGold`。

```ts
// 測試草稿 tests/CityWarSettle.test.ts
test('勝：目標城歸玩家、敵兵 -30%、邦交 -50、出征次數不在此增加')
test('敗：城不換主、敵兵 -10%')
test('同一個 battleClaimId 第二次：世界、黃金、日誌都不變')
test('目標城開戰後被別家拿走：回 null，什麼都不改')
test('clearedStageIds、首戰里程碑不因城戰改變')
test('沒有可出戰武將的早退路徑也會結城戰')
test('結算後存檔、讀回，城主與勢力一致')
test('與自動結算同一勝敗：世界狀態逐欄相同')   // 靠 P1
```

## P3 入口

```ts
/** 預覽版且網址帶 ?cityBattle=1 */
export function cityBattleFlagged(preview?: boolean, search?: string): boolean;
// CampaignHost 多一個可選成員；沒給就沒有第二顆鈕
command?: (nationId: string) => Promise<void>;   // 扣次數→存檔→組遭遇→switchScene(Battle)
// BattleEntryParams 多一欄；BattleResume 會整包保存 entry
cityWar?: CityWarBattle & { readonly seed: string; readonly officerIds: readonly string[] };
// loadEncounter：id 以 'citywar-' 開頭時由 entry.cityWar 呼叫 buildCityBattleEncounter
```
注意：`loadEncounter(id)` 目前只收字串（`BattleSceneLoader.ts:287`），四個呼叫點要能拿到 `cityWar`：建議開戰時 `registerRuntimeEncounter(encounter)`，撿回接續時由 entry 重新產生再註冊。

```ts
// 測試草稿 tests/CityBattleEntry.test.ts
test('預設關：host.command 是 undefined、確認窗只有原本兩顆鈕、沒有任何 citywar 遭遇被註冊')
test('開啟：次數先扣並存檔，再切場景；參數帶 cityWar、不可極速決戰')
test('產生器回 null（名冊空）：不扣次數，退回自動結算並說明')
test('重打鈕在城戰不出現／restartBattle 回 false')
test('撿回接續：同一份 entry 產出同一場遭遇，只結一次')
```

## 還沒查的
撿回接續 F 線正在走，等它的表；`uxConfirm` 加第三顆鈕的寬度要在三種測試尺寸跑 `checkUxScreen`。
