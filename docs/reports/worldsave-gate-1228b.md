# 世界存檔接線 出包前獨立驗收（wt-w 7c7bd68e9 對 wt-w0 195201f1d）

結論：**可出（worldTableOn 維持關）；不可打開開關**。前提是總 PM 接受 ① 的兩項差異是刻意的。

tsc：EXIT 0。全測：23145 過、1 紅（「尚無新框美術的階用共用框圖暫代」，即已知的 tally_frame_white）、4 略過。
腳本在 out/worldsave/scripts/（複製到 tests/zz_tmp/ 後用 run.sh 跑；q1 兩樹都跑，比對用 cmp.js）。

## ① 開關關與改前逐位元相同：不過（兩項差異，都是 Duet 要求的）
q1：固定 Date/亂數，新檔、14 季、戰鬥、出征、招募、毀約、天下大亂、存讀檔，共 47 個快照。
1. `rivals.nations[].rejoinBlockedUntil`：改後保留、改前丟掉（47 快照中 29 個不同）。位置 core/systems/RivalNations.ts:578，不受開關控制。
   重現：`setRivals` 傳入 wu.rejoinBlockedUntil=30，改前快照沒有此鍵，改後 =30。
   這也是行為改變：退盟後的再結盟冷卻（diplomacy/AllianceTreaty.ts:210）以前經 setRivals 就消失，現在會生效。
2. 分片清單多一片 `rivals`（shared/api/BSaveSlicer.ts:26），47/47 步都有。伺服器 BStateStore 會多存一列。
除此之外快照、其他分片雜湊、差異 patch 全部相同。

## ② 開關開、清空寫 {}/[]/0：過（客戶端快照）
q2、q5、q6：新檔未換季、天下大亂、存檔再讀，七欄都在，值為 {}、[]、0；rivals 一直有寫。
「學府年數減到 0」無法判定：客戶端沒有任何程式會遞減 pendingAcademyYearSeasons，只能驗到載入 0 後原樣寫回 0。
伺服器端是否真的清空，見 ⑤。

## ③ 三種舊檔：過
q5（開關關、開各一輪）：無欄、部分欄、null/字串/數字/陣列/物件/NaN、壞項目、幽靈 id。都不丟例外，再存再讀相同，跑 3 季不壞；世界欄以外資料不掉。
rivals 本身是壞值時會重置成初始勢力（既有行為）。
附註（不列不過）：worldCities 單筆壞掉只丟那筆、之後不補。wei 四城 garrison="x" → 57 城、wei 0 城但未滅亡，永久如此（WorldTruthSave.ts table()；WorldLordSeason.ts:citiesOrBackfill 只在全空時補）。

## ④ 開→關→開：過
q6：關的期間讀檔、打 3 仗、換季、存檔，七欄原樣；再開讀回相同。關的期間天下大亂 → 清成空值，再開不復活；關的期間開新局 → 不帶欄位。
附註：關的期間打下的地不進城表。wei territories 5→2，城表仍 wei 4 城、玩家 2 城（設計為只保留不更新）。

## ⑤ 差異上傳：不過
正常的一次攻城：過。q4：分片只變 rivals、world_cities、world_wars；worldCities 兩筆 patch（ownerId、garrison）+ worldWars 一筆，同一次 save。
（第一次換季前就攻城時會一次補寫 61 城，屬正常。）gameTime 沒變時不在 patch 內，但套在同一份伺服器存檔。開自動存檔換 6 季，沒看到「新 gameTime 配舊天下」的寫入。

不過處：陣列縮短 2 格以上時，差異 patch 會被伺服器拒收或套錯。
- core/services/DeltaPatchBuilder.ts `_diffArrays`：由小到大送 remove 索引；server/src/sync.ts:112-119 依序 splice。
- 最小重現（q4）：base `{worldPacts:[a,b]}` → current `[]`，預期 `[]`，實際 `[b]`（靜默錯）；3 筆 → `Invalid array index: /worldPacts/2`。
- 真實 SyncManager + CloudSaveSync + createSyncApp（q3）：開關開、第 12 季天下大亂 → HTTP 400 `Invalid array index: /worldWars/6`。
  客戶端 gameTime 12、wars 0、pacts 0、cities 0；伺服器停在 11、11、25、61，之後兩季仍是 11。
  CloudSaveSync 失敗後照樣前移 baseSave，所以不會補送。
- 這是**改前就有的錯**：q3_w0 在 195201f1d 上 journalEntries、seasonPersonality 同樣 400，伺服器停在 11 季、客戶端到 23 季。
  本次新增 worldWars、worldPacts、戰事內 officerIds/allies/rounds 這些會縮短的陣列。
- 影響範圍：走 /sync/delta（server/）的同步。是否已在正式環境啟用：無法判定。

## 白名單 vs 分片表：一致
B_FIXED_SLICES 的欄位都在 SYNC_PATCH_ROOT_KEYS 與 SYNC_ROOT_KEY_KINDS；八個新片都是 mirror。

## 其他（伺服器/部署）
- 本樹沒有「缺了就保留」清單（BStateStore.apply 仍刪掉沒收到的 mirror 片）。Duet 要求 1 屬伺服器端，無法在此驗；開開關前必須先上。
- 舊伺服器拒收新欄位時，SyncDeltaDefer 會扣住天下六欄、照送 gameTime 與 rivals；pendingAcademyYearSeasons 也不在該組內。依約定伺服器先部署即可避開。
