# 換存檔驗收：跨局配對（③ 可分辨修前修後）

## 做法
- `tools_node/cloud-sim/gen-crosspair.ts` 產兩局，不靠真實存檔：
  - 甲局 `--phase=A --seed=1 --name=xp-A`：開局後，走正式入口 `GameSession.recordBattle(ids, 'player-win', ...)` 打贏首戰並結算，再落盤。firstBattleCleared=true，npcPlayerId=npc-1。
  - 乙局 `--phase=B --seed=2 --name=xp-B`：同一版程式、不同種子，開局後不打首戰，直接落盤。firstBattleCleared=false，npcPlayerId=npc-2。
  - 甲局目前只做到首戰旗標。官職、坐騎、打探、活教官、升級城未寫（做不到的欄位照寫沒有，不偽造）。
- `accept.sh` 語料加入 xp-A、xp-B；配對加入 `xp-A→xp-B`（③ 的紅）與 `xp-B→xp-A`。
- `gen-samples.ts` 的 `dumpSample` 不再覆寫已存在的 `fresh.json`，改寫 `fresh.regen.json`。
- xp 樣本未入庫（約 210KB，改由上列指令重產）。產生指令在 r42 工作樹內執行，種子與版本固定。

## 兩次實跑（accept.sh，同一份語料）

| 基底 | 結束碼 | ① | ② | ③ | ④ | ⑤ | 耗時 |
|---|---|---|---|---|---|---|---|
| r41 d07f168715 | 1（有紅） | 綠 | 綠 | **紅**：xp-A→xp-B 差 2 處，`mem.resources.firstBattleCleared` | 綠 | 綠 | 77 秒 |
| r42 559b4b5f87 | 0（無紅） | 綠 | 綠 | 綠（4/6 組與單獨讀入相同，同局回溯 2 組已知） | 綠 | 綠 | 76 秒 |

- r41 的 ③ 紅與預期一致：甲局的首戰旗標殘留到乙局。
- r42（559b4b5f87，含修正）全綠。
- 語料：r41 紅輪 corpus 含 xp-A、xp-B；r42 綠輪 8 份（含 xp-A、xp-B）。

## 注意
- ③ 的同局回溯（g131、gold 的 fresh↔Y10S1）仍列為已知、不計紅，與 PROG-2-11004 設計無法區分。
- 本次不含 LONG_SAVES、UB_SAVES 真實存檔；舊 D 建議不推，隊長已裁定不推。
- 驗證的基底是 r41 與 r42 完整 SHA。r42 的 SHA 為 559b4b5f87b259311893d02d81a6126ee9d3a983。
