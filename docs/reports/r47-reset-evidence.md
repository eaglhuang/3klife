# 重置時玩家城不動的證據（r47 erawipe，N50 與預設種子）

## 結論
- 重置前後玩家城的城主逐城相同：seed 2（44 城）、seed 7（50 城）、20261229（51 城）三組全部「相同=Y」，沒有 N。
- 88 次換季中 military 整包（cityTroops、cityTroopsCap、recruitRegen、food、foodCap、woundedCamp）變動 0 次，三組皆然。
- 限制：本輪沒有觸發「重排」事件（重排季=[]）。三組都在第 36 季（seed 2 為第 48 季）走公開預設的重置路徑（_resetWorldTruth → _restorePlayerCities），這條路徑依 T 先前裁定即為公開預設的「重排」。
- 限制：守軍欄位 WorldCity.garrison 對玩家城恆為 0，所以逐城「守軍相同」只是 0 對 0，沒有實質檢驗。玩家守軍實際在 military.cityTroops，已用整包比對證明重置不改它。
- 限制：非玩家城守軍在重置後會依諸侯兵力重新配發（backfill），seed 2 季 48 淨變化 −850。這是既有行為，T 已裁定不改。

## 數據
| 種子 | 重置季 | 玩家城（重置前後） | RESET-CMP 行數 | 相同=N | military 有變 |
|---|---|---|---|---|---|
| 2（N50） | 48 | 44 | 44 | 0 | 0／88 |
| 7 | 36 | 50 | 50 | 0 | 0／88 |
| 20261229 | 36 | 51 | 51 | 0 | 0／88 |

另 seed 1（N50）：季 56 重置前後，世界表與城表城數皆 50，差集為空（僅量城數，未跑逐城比對）。

## 可重跑指令（在 r47 工作樹，erawipe 腳本為本機未推版本）
    ERA_SEED=7 ERA_SEASONS=80 ERA_HOOK_RESET=1 ERA_OUT=/path/out.txt \
      npx ts-node --transpile-only -r ./tests/register-cc-test-stub.js \
      -r ./tests/register-tsconfig-test-paths.js --project tsconfig.test.json \
      tools_node/cloud-sim/scenarios/erawipe.ts
    # 種子 2 加 ERA_STOP_AT=50；種子 20261229 把 ERA_SEED 換成 20261229（預設）

判讀：stdout 中 RESET-CMP 行應全為 相同=Y；MIL總計 行應為 有變=0；CITYSET 行的僅世界表與僅城表都應為空。
