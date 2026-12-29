# r55 重跑（D2 新判準、A 退版讀回、N2 註記）

SHA：674c624c532683f63644b395cfcfbe022eebe281（r55，detach 工作樹 r64-wt-r55，node_modules 為 cp -al 硬連結）
不推送；未改產品檔、i18n、r43-wt 既有檔、cs-onoff-wt。

## ① D2 新判準（讀檔途中失敗）

- 判準：主動存檔回 err ＋ 讀入與失敗後 player.save 逐葉鍵差異，扣掉 savedAt、progressSeq.at、progressSeq.n 後為空。
- 實作：cs-tools/tools_node/cloud-sim/carryover-r55-d2-ignore3.ts（新檔；流程同 carryover-r55-d2.ts）。既有檔未改。
- 結果：**綠**
  - 讀檔途中 save() 回 ok（wrote nothing to player.save）；讀檔拋錯 E190（模擬）。
  - 失敗後主動存檔回 err（E190 SAVE_FAILED）。
  - 逐鍵差異（扣掉三鍵）：失敗後 []；主動存檔後 []。
  - 注意：寫入鍵含 set:player.save.loadfail（讀檔失敗時的另存鍵，內容為 player.save 副本）。它不是主檔 player.save，新判準不計；但舊判準「寫入鍵為空」會判紅。此鍵的寫入行為需 T 知悉。
- r55-acceptance.sh 內的 D2 判準段仍是舊版（未改，依派工單）。

## ② A 補段：r55 存 → r54 讀回（退版安全）

- r54＝78e744fe1d265047101d86bf926555d9735ae8e6；git archive 到 /home/user/cloud-sim-work/r64-r54-archive/。
- 環境偏離：除派工單的 assets/scripts 與 tests 外，另取 assets/resources（r54 讀 JSON 資料必需，缺則讀取失敗）、package.json、tsconfig.json、tsconfig.test.json，node_modules 為 cp -al。
- 結果：r55 讀入→存，r54 再讀，player.save 比對全綠：fresh、Y3S1、Y10S1、r45-scen 的 a1.in、c.in、d.in（共 6 份）。
- 未覆蓋：反向（r54 存 → r55 讀）；B／C／D1／D3／N1 未跨版跑；只跑 r55 存與 r54 讀的 swap 流程，非完整 r55-acceptance.sh。

## ③ N2

- 未覆蓋（由 F2 的計時器測試涵蓋：離開大街會清）。本次未另跑。

## 清理

- git worktree remove：r64-wt-r55；rm -rf：r64-r54-archive（先 ls 確認）；暫存 json 已刪。
- 未動 pid 4826；未停 127.0.0.1:8765。
