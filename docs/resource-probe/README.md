# 資源管理器開關比對腳本（假引擎，不等於真 Cocos）

比對「過渡版／正式版」兩種開關下，哪些資源被放掉。底版是 `f5c0c84d8b`。

用法：把 `*.ts.txt` 複製到 `tests/repro/` 並去掉 `.txt`，再用 ts-node（專案既有的測試設定）個別執行 `safety.ts`、`counts.ts`、`wiring.ts`。`safety.out` 是當時的輸出；之後 `ef8d4fa01` 修了貼圖誤放，重跑結果會不同。
