# r55 反向驗證：r54 存 → r55 讀

- r54＝78e744fe1d265047101d86bf926555d9735ae8e6（git archive：assets/scripts、assets/resources、package.json、tests、tsconfig*.json）。
- r55＝674c624c532683f63644b395cfcfbe022eebe281（detached worktree，node_modules 為 cp -al 硬連結）。
- 方法：沿用 r55 A 段的 swap.ts（load／reload 模式），方向對調。每份三步：
  1. r54 讀入原樣本 → r54 存（r54.saved）。
  2. r55 讀入 r54.saved → r55 存（r55.saved）。
  3. r55 再讀 r55.saved（r55.reread）。
- 樣本：fresh、Y3S1、Y10S1（samples/88c3175289）；r45-scen 的 a1.in、c.in、d.in。
- 判準：讀入不報錯（console.error 0 條、load 回傳成功）；關鍵欄位（gameTime、leadGeneralId、deck、resources）r54 存 vs r55 存一致；r54 存與 r55 存的 player.save 逐鍵差異扣 savedAt、progressSeq.at、progressSeq.n 後為空；r55 存→再讀的 player.save 逐鍵差異為空。

## 結果

| 樣本 | 結果 | r55 讀後 t／主將 | 讀入報錯 | 關鍵欄位 | 逐鍵差異（r54存 vs r55存） | 再存讀差異 |
|---|---|---|---|---|---|---|
| fresh | 綠 | Y1S1／zhang-fei | 0 | 同 | 0 | 0 |
| Y3S1 | 綠 | Y3S1／gan-ning | 0 | 同 | 0 | 0 |
| Y10S1 | 綠 | Y10S1／deng-ai | 0 | 同 | 0 | 0 |
| r45-a1 | 綠 | Y5S2／zhang-fei | 0 | 同 | 0 | 0 |
| r45-c | 綠 | Y1S1／zhang-fei | 0 | 同 | 0 | 0 |
| r45-d | 綠 | Y1S3／zhang-fei | 0 | 同 | 0 | 0 |

- 首條紅字：無。
- 三步流程各步 exit 0。

## 未覆蓋

- 只比對 player.save。player.save.rev、player.save.bak 與 localStorage 鍵未比對。
- 未跑 r55-acceptance.sh 的 B／C／D1／D2／D3／N1 段，未跨版跑。
- 逐鍵差異判準為 r54 存與 r55 存的全檔比對，未另列人工欄位白名單。

## 清理

- 暫存 json 與 driver 腳本（scratchpad r66）已刪。
- r66-r54-archive、r66-wt-r55 worktree 已刪（刪前 ls 確認）。
- 未推、未改 r43-wt 既有檔、未改 cs-onoff-wt、未改產品檔與 i18n／資源、未動 pid 4826、未停 127.0.0.1:8765。
- 未新增 carryover-r55-rev.ts（沿用 swap.ts，不需要）。
