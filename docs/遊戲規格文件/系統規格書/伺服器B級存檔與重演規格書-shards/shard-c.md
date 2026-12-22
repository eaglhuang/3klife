<!-- doc_id: doc_spec_1657 -->
# 伺服器 B 級存檔與重演規格書（SRV-14，分片索引） — 10–13 錯誤碼、測試、待決題、實作卡切分

> 這是 `伺服器B級存檔與重演規格書.md` 的「10–13 錯誤碼、測試、待決題、實作卡切分」分片。完整索引見 `docs/遊戲規格文件/系統規格書/伺服器B級存檔與重演規格書.md`。

## 10. 錯誤碼（提案：E711～E716，屬 SRV-01 的 E700～E719 段）

由實作卡寫入 `shared/api/ApiErrors.ts`；寫入前本表只是提案。

| 碼 | reason | 說明 |
|---|---|---|
| E711 | `BSTATE_MISSING` | 伺服器沒有這位玩家的 B 級基底（還沒搬家）；命令只記錄，`save.pull` 回 `bstate:'missing'` 請客戶端送 `save.full` |
| E712 | `BSTATE_DIVERGED` | 檢查點裡 `owned` 分片的雜湊和伺服器不一致；依 `server.enforce` 只記錄或以伺服器為準（第 5.5 節） |
| E713 | `REPLAY_UNDECLARED_READ` | 重演器讀了未宣告的分片或用到非決定性來源；該筆改為只記錄並告警（程式 bug，不處罰玩家） |
| E714 | `BSTATE_SLICE_TOO_LARGE` | 分片超過 `server.bSliceMaxBytes`；拒收該分片，其他分片照收 |
| E715 | `CHECKPOINT_STALE` | 檢查點的 `ackSeq` 早於伺服器 `bstate_base_seq`；忽略整份，回最新水位 |
| E716 | `REPLAY_BACKLOG` | 待重演積壓超過上限；暫停重演、只記錄、告警（第 9.2 節第 5 條） |
| E717～E719 | 保留 | — |

不一致本身沿用 `E700 REPLAY_MISMATCH`。

---

## 11. 測試（交給實作卡補進 SRV-13）

| 編號 | 案例 | 預期 |
|---|---|---|
| TC-SRV-BSAVE-01 | 第一次 `save.full` | 切成分片、全部有雜湊；A 級欄位不在任何分片；依擁有權表標 `owned`／`mirror` |
| TC-SRV-BSAVE-02 | `BSaveSlicer.split` 後 `merge` | 回到原快照（C 級欄位除外） |
| TC-SRV-BSAVE-03 | 一批 10 筆 `academy.step` | 伺服器分片與客戶端分片雜湊一致；`b_state` 只寫入 2 列（`nurture`、`roster:<學員>`） |
| TC-SRV-BSAVE-04 | 改包客戶端把一步的屬性成長加倍 | `E700`；`'clamp'` 時 `delta.bstate` 帶伺服器分片 |
| TC-SRV-BSAVE-05 | `'log'` 模式同上 | 只寫 `anomaly_log`；分片降 `mirror`；下一次檢查點後升回 `owned` |
| TC-SRV-BSAVE-06 | 檢查點的 `owned` 分片被竄改 | `E712`，伺服器不採用 |
| TC-SRV-BSAVE-07 | 檢查點 `ackSeq` 落後 | `E715`，整份忽略 |
| TC-SRV-BSAVE-08 | 一批重演超過 6ms 預算 | 從超出那筆起寫 `owned` 分片的命令標 `pending_replay`；只寫 `mirror` 的照常；alarm 跑完後分片與一次跑完相同 |
| TC-SRV-BSAVE-09 | 分段中途丟例外 | 該段分片與 `command_log` 都沒有寫入 |
| TC-SRV-BSAVE-10 | 重演器讀未宣告分片 | `E713`，該筆只記錄 |
| TC-SRV-BSAVE-11 | `task.settle` 重演 | 獎勵經 `reward.claim`，`grantKey` 相同；重送不重複入帳 |
| TC-SRV-BSAVE-12 | 決定性 | 同一批命令在 Node 與 Bun 重演，分片雜湊相同；掃描工具在重演範圍抓到 `Date.now()` 時失敗 |
| TC-SRV-BSAVE-13 | 換裝置 `save.pull` | `owned` 分片內容來自 `b_state`，不是舊快照 |
| TC-SRV-BSAVE-14 | 積壓超過 500 筆 | `E716`、告警、分片降 `mirror` |

---

## 12. 待決題（2026-12-21 使用者裁定：全部照建議定案）

使用者 2026-12-21 16:32 回覆「照建議定案」：下表八題一律採「建議」欄，作為實作依據。Q-SRV-143 的兩週觀察期滿後要不要改 `'clamp'`、Q-SRV-145 的上限實測回寫，仍由企劃與使用者確認。

| 編號 | 題目 | 定案（原建議） |
|---|---|---|
| Q-SRV-140 | 分片粒度：名冊每位武將一列，還是整份一列？ | 每位武將一列；培育只改一位，省讀寫與解析 CPU |
| Q-SRV-141 | 培育命令的名稱與粒度（每一步、每回合、每學期）？ | 每一步一筆 `academy.step`；與 SRV-08 第 6.5 節量測單位一致，種子一步一個 |
| Q-SRV-142 | 客戶端多久送一次檢查點？ | 每 50 筆 B 級命令或 24 小時，取先到者；`mirror` 分片減少後再拉長 |
| Q-SRV-143 | `'log'` 模式分歧時伺服器採誰？ | 降 `mirror`、下一次檢查點採用客戶端（第 5.5 節）；至少收 2 週再改 `'clamp'`，由企劃與使用者確認 |
| Q-SRV-144 | `owned` 分片的命令要讀 `mirror` 分片怎麼辦？ | 允許讀，但結果視為「依賴未驗證資料」，只比對不下發 `body`；讀寫都要 `owned` 才下發 |
| Q-SRV-145 | DO 單列、單值大小上限與 `server.bSliceMaxBytes` | 先用 256 KB；上線前以 Cloudflare 官方頁確認後回寫第 4.1 節 |
| Q-SRV-146 | 必定重演批次 2（技能、物品突破）要不要提前？ | 排行模式上線前必須完成，否則排行陣容屬性仍可造假（第 7.1 節第 1 條） |
| Q-SRV-147 | 搬家當下的進度怎麼防造假？ | 第一版信任；搬家後若首批重演即大量不一致，標記帳號供人工檢視，不自動處罰 |

---

## 13. 實作卡切分（建議）

本節只列切分，不另開卡號；開卡時由總PM 依序派工。

1. **分片切割與雜湊（shared）**：`BSaveSlicer.split／merge`、`bSliceHash`、擁有權表 `B_SLICE_OWNERSHIP`；單元測試 TC-SRV-BSAVE-01、02。
2. **DO `b_state` 表與搬家**：`schema.ts` 遷移、`save.full` 寫分片、`save.pull` 組回、`bstate:'missing'`、檢查點處理（第 5.3 節）；TC-SRV-BSAVE-06、07、13；回寫 SRV-07 第 2 章。
3. **有狀態重演器介面**：`BReplayer`、`ReplayContext`、`SliceReader`（未宣告讀取丟 `E713`），擴充 `ReplayRunner` 與 `PlayerAuthority` 的分段寫回；TC-SRV-BSAVE-08、09、10、14；錯誤碼 E711～E716 寫入 `ApiErrors.ts`。
4. **學府培育命令化**：`academy.step／abandon／graduate` 客戶端改送命令、規則抽成純函式並確認不依賴 `cc`、種子用途 `train`；`ruleVer` 遞增。
5. **批次 1 必定重演處理器**：`wallet.spend`、`academy.*`、`task.*`、`occupancy.*`、`reward.claim`（拿掉 `defaultEntropy()`）、`item.grant／consume`、`shop.sell`、`collection.*`；設定 `mustReplay`；TC-SRV-BSAVE-03、04、05、11。
6. **決定性守門**：掃描重演範圍禁用呼叫的工具與 Node／Bun 黃金檔；TC-SRV-BSAVE-12。
7. **CPU 基準擴充**：`tools_node/bench/server-replay-cpu-bench.ts` 加入每種重演器與分片解析成本，回寫 SRV-08 第 6.5 節與本書第 9.1 節。
8. **下行 `delta` 與 `enforce` 切換**：客戶端套用 `delta.bstate`、重套未確認命令；SRV-11 第 4 章加「分片分歧率」告警。
9. **批次 2**：`skill.*`、`item.use／breakthrough`、`family.*` 重演器，`roster:*` 與 `family` 升 `owned`（排行模式上線前，Q-SRV-146）。
10. **規格回寫**：SRV-01 第 4.1 節、SRV-07 第 2 章、SRV-13 第 3、4 章補 BSAVE 區與卡對照。
