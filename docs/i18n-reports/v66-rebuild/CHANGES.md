# v66 重建報告 (CHANGES)

- zip sha256: 8DBA9D5C8CBAB337272C0E663C66A06C86E5CFB228D4388F150284B1E4F11474（符合）
- zip 大小: 3977410（符合）；檔數 2110（parts 666、i18n-requests 671、i18n-src 764、assets/resources/i18n 根層 9，符合）
- 路徑檢查: 無絕對路徑、無 ".."、無 symlink，只落在四處
- 基底: 48d89e0ff8（本地 repo 查無此 object，待確認）
- 重建 wt: `/tmp/claude-0/s/590036988004/scratchpad/v66s/wt`，HEAD c929911530（分支 i18n-translation/steward-1225-a 當前 HEAD）
- 重建工具 tools_node/i18n-shards.js 最後提交: b1632ad474；HEAD: c929911530

## 變動清單
- 重建後 wt 四處與 pkg/ 原包逐檔比對: 變動 0、新增 0、缺漏 0（2110 檔全同）
- `i18n-shards.js --write` 無變更（no change）
- 因此本目錄不複製任何檔案

## 四語主檔 sha256（wt，同 pkg）
- zh-TW.json 63f57291944d8721c423d1a5dc4b34a24fafc6907cec2461029dc28a2b7e23da
- zh-CN.json 6615acf1a7cb7950256b499e42d16259a6dda3c4a3edfca87ea42f783ae248b4
- en.json 7cae0b09503d98a90804b67a10c5199a90749c39d4091cd1c4e2e68a71fc3355
- ja.json ae90be9e5c99758c0872d70e50aafe96b94b4e52779e580d2ecf52ee28d7d92d

## 四語鍵數（主檔 JSON 頂層鍵）
- zh-TW 16196；zh-CN 16187；en 16187；ja 16187
- check-i18n-four-locale 工具報告（含 parts 合併）: 基準 zh-TW 20767；zh-CN/en/ja 各 20758

## 相互缺鍵（相對 zh-TW）
- zh-CN、en、ja 各缺 9 鍵（主檔比對，工具亦同）:
  intel.err.silver, intel.err.unavailable, intel.err.nothing_new, granary.err.quota-full, granary.err.granary-full, granary.err.insufficient-gold, granary.err.insufficient-food, granary.err.invalid-amount, granary.err.no-treasury
- 多餘鍵: 0

## ui.lords.block.locked / stage（提交 185cd38111 對照）
- 四語與 185cd38111 完全一致，未改動。

## 檢查結果（exit code）
- i18n-shards.js（drift）: 0（OK 191 shards, big files in sync）
- i18n-requests-check.js: 1（v66-orientation-preview.json[1] 的 ui.preview_host.load_failed 與 PROG-2-12798.json 重複請求）
- check-i18n-duplicate-keys.js: 0
- check-i18n-missing-keys.js: 0（total 2，為程式碼引用缺鍵 ui.damage.receive、ui.general.str）
- check-life-i18n.js: 0
- check-encoding-integrity.js: 0
- i18n-four-locale-check.js: 0（但報告失敗項合計 27，缺鍵 9 為主）
- i18n-dup-zhtw-check.js: 0（979 warnings）
- i18n-overflow-check.js: 1（16122 overflow risk，27 missing translation）
- validate-i18n-coverage.js: 0（missing=0）
- i18n-permission-check.js: 1（ja.json 投影鍵被非 manager 改動；另 WARN 大量 shard 變更）

未執行: npm ci（未需要，工具皆以 node 直接跑）。
