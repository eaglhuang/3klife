# 啟動載入量測與「只載目標語系分檔」（公開版 v64）

## 改前
- `I18nSystem.loadPartFiles()` 用 `loadDir` 抓全部分檔；公開版沒有合併打包，實際是 **305 個獨立請求**（index.json＋四語各 76）。啟動到大廳前共 419 個請求。
- gzip 後分檔合計約 614KB，其中 zh-TW 約 153KB，多載 228 檔約 460KB。
- 4G 節流（下行 9Mbps、往返 170ms），到最後一個請求完成：全抓 29.5／29.6 秒，其他三語改由本機直接回（模擬不抓）26.3／26.1 秒，差約 3.3 秒。
  本機伺服器是 HTTP/1.1（最多 6 條連線）；正式站若走 HTTP/2，往返的代價小很多，只算頻寬約省 0.4 秒。實際落在 0.4～3.3 秒之間，未在正式站量。

## 改法（i18n-target-only-1229e.patch）
只載目標語系；某群缺目標語系檔才載 zh-TW。併出的字串表四語逐鍵與全載相同（tests/I18nPartsPick.test.ts）；切換語言時抓該語系的分檔；清單取不到或任一檔失敗時與原本一樣回空並記警告。不動語系檔。

## 啟動請求前 15 名（gzip 後 KB，全抓版）
| KB | 內容 |
|---|---|
| 3721 | assets/main/index.ae06a0145.js |
| 909 | fonts/notoserif_tc/notoserif_tc |
| 756 | cocos-js/_virtual_cc-DlKRy4lP.js |
| 705 | fonts/notosans_tc/notosans_tc |
| 589 | src/chunks/bundle.js |
| 367 | sprites/generals/lite/sun_quan_portrait_lite/spriteFrame |
| 367 | sprites/generals/lite/liu_bei_portrait_lite/spriteFrame |
| 350 | i18n/zh-TW |
| 196 | assets/resources/config.ae06a0145.json |
| 177 | cocos-js/assets/bullet.release.wasm-BIzkn7bF.wasm |
| 135 | data/generals |
| 115 | assets/main/native/d0/d032ac98-05e1-4090-88bb-eb640dcb5fc1@b47c0@74afd |
| 115 | assets/main/native/d0/d032ac98-05e1-4090-88bb-eb640dcb5fc1@b47c0@bb97f |
| 113 | assets/main/native/d0/d032ac98-05e1-4090-88bb-eb640dcb5fc1@b47c0@e9a6d |
| 108 | assets/internal/import/07/07d3aae9f.json |

同類「整包載、只用一點」的候選（只看大小與名稱，沒有追用量）：`data/generals`、`data/mission-defs-bundle`、兩個中文字型（整套字檔）。
