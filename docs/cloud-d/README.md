# 雲端 D 線：全專案抓蟲與補測試（2026-12-25）

起點 `test/stack-1225-g` 4950c9dd1b。

| 檔案 | 內容 |
|---|---|
| `測試穩定性.md` | 第 1 項 |
| `抓蟲清單.md` | 第 2 項：逐系統讀程式找到的錯 |
| `長跑與效能.md` | 第 3、4 項 |
| `未使用清單.md` | 第 5 項（只列，沒刪） |
| `repro/` | 第 2 項的失敗測試（不在 `npm run test:unit` 的掃描範圍內） |

## 跑重現測試
在倉庫根目錄：

```
node node_modules/ts-node/dist/bin.js --transpile-only \
  -r ./tests/register-cc-test-stub.js -r ./tests/register-tsconfig-test-paths.js \
  --project tsconfig.test.json docs/cloud-d/repro/run.ts docs/cloud-d/repro/market-gacha/*.test.ts
```

資料夾另有 `domestic-mission`、`outing-academy`、`life-save`。四組目前共 33 案紅，紅代表問題存在。
