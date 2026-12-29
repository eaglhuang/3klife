# 匯入探針（A3，v65 測試存檔）

## 存檔
- 檔名：export-v65-季2.json（不隨此次推送，檔案太大）
- sha256：a2e329d17f0688615ca07e2ce05d6b1a665d63e59d216d82e9cd386cbae21126
- 大小：38968 bytes
- 內容：v65 原始碼（cloud/v65-no-wipe，ed1a692af）跑 erawipe seed 1、第 2 季快照，經 gen-export 包成 3klife-save，decode 自檢 OK。

## 重新產生（與上面 sha 相同即為同一份）
在 cloud/v65-no-wipe 工作樹，把 tools_node/cloud-sim/scenarios/erawipe.ts 與 gen-export.ts 放進去（兩者取自 r47-long 的 A3 本機版）：

    ERA_SEED=1 ERA_SEASONS=10 ERA_DUMP_SEASONS=2,10 ERA_DUMP_DIR=out ERA_OUT=out/run.txt \
      npx ts-node --transpile-only -r ./tests/register-cc-test-stub.js -r ./tests/register-tsconfig-test-paths.js --project tsconfig.test.json tools_node/cloud-sim/scenarios/erawipe.ts
    npx ts-node --transpile-only -r ./tests/register-cc-test-stub.js -r ./tests/register-tsconfig-test-paths.js --project tsconfig.test.json tools_node/cloud-sim/scenarios/gen-export.ts out/snap-季2.json out/export-v65-季2.json

## 現象（v65 版，公開 build 本機 8765 埠）
- 設定→存檔備份→匯入存檔 選檔後，備份面板無任何狀態文字。
- 「開始遊戲」停在標題，不進遊戲。
- console：無 pageerror；匯入前後 localStorage 只有 CLIENT_DEVICE_ID、3klife.locale，無存檔鍵。
- IndexedDB 只有 3KLifeData v1（未量內容）。
- 未確認原因：可能是 file input 未收到檔案，或 importSave 未呼叫。

## 探針
見 driver.js（Playwright 常駐驅動，cmd.txt 逐行下指令，out.txt 出結果，console.txt 記 console 與 pageerror）。
