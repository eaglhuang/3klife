# r54 D2 驗證（讀檔失敗後存檔／讀檔成功後補存）

SHA：78e744fe1d265047101d86bf926555d9735ae8e6
工作樹（已刪）：/home/user/cloud-sim-work/r62-wt-d2v
輸入樣本：/home/user/cloud-sim-work/cs-tools/tools_node/cloud-sim/samples/88c3175289/fresh.json
產物（小型 JSON／log）：/home/user/cloud-sim-work/r62-d2v-out/

主檔鍵：player.save。sha 為 canonical JSON（鍵排序）前 16 碼。

## 來源說明

- 子情境 ① 沿用 cs-tools/tools_node/cloud-sim/carryover-r54-d2.ts（原檔在 cs-tools，不在 r54 commit 內）。讀檔途中注入讀取失敗，讀檔途中呼叫 session.save()，失敗後呼叫 session.save() 作為主動存檔。
- 子情境 ② 為新寫的 tests/zzCarryOverR62D2v.ts（只存在於已刪工作樹）。讀檔途中呼叫 session.save()，讀取正常。讀完瞬間的狀態變化以包裝 session.createSnapshot 注入一次：在讀檔結束、比對基準之後的第一次呼叫時，把 resources.fame（_fame）+7。
- 原因：程式碼在讀檔結束與比對之間沒有 await 缺口，外部無法在兩者之間改狀態，故以包裝注入。

## 子情境 ① 讀檔失敗後主動存檔

| 項目 | 值 |
|---|---|
| 讀前 主檔 sha | f5b798626cda9ba7 |
| 讀檔途中 session.save() 回傳 | ok（只記下要存，未寫主檔） |
| 讀檔結果 | 失敗（E190 SAVE_FAILED：模擬讀檔中途失敗） |
| 讀檔途中與失敗後寫入的鍵 | set:player.save.loadfail（原樣備份，非主檔） |
| 讀後 主檔 sha | f5b798626cda9ba7（與讀前相同） |
| 失敗後主動存檔 session.save() 回傳 | err：`blocked:[ApiSaveGateway] 存檔失敗 E190 SAVE_FAILED：[PlayerSaveService] 讀…` |
| 主動存檔後 主檔 sha | f5b798626cda9ba7（不變） |
| 主動存檔寫入的鍵 | set:player.save.loadfail（同上，非主檔） |

判定：綠。主動存檔回 err，主檔 sha 前後相同。

首條紅字：無。

## 子情境 ② 讀檔成功路徑

| 子情境 | 讀前 sha | 讀中要求存 | 讀後變化 | 讀後 sha | 寫入鍵 | 讀後 fame | 判定 |
|---|---|---|---|---|---|---|---|
| a 狀態有變 | f5b798626cda9ba7 | ok（只記下要存） | fame 0→7 | a34e1c4a8f6f2082 | player.save.bak、player.save、player.save.rev | 0→7（主檔含變化） | 綠 |
| b 狀態沒變 | f5b798626cda9ba7 | ok（只記下要存） | 無 | f5b798626cda9ba7 | 無 | 0 | 綠 |

判定：
- a：主檔 sha 變，內容含 fame=7，符合「應補寫」。
- b：主檔 sha 不變，無寫入，符合「不寫」。

首條紅字：無。

## 未覆蓋

- 子情境 ② 的「讀後變化」是注入方式，不是玩家實際操作觸發。
- 未檢查主檔以外的其他鍵內容是否正確（只記錄寫入鍵清單）。

## 結論

① 綠；② a 綠、b 綠。全部判定綠。
