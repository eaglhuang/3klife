# 給 Duet：命令 outbox 接伺服器前要修的兩處（只寫建議，不改伺服器）

底：`cloud/stack-1229-a`。以下為讀碼結論，**沒有實跑**。

## 一、合併過的清單會缺號，整批被拒
**重現**
1. 客戶端 outbox 累積超過 500 筆，其中有相鄰、同幣別同理由的 `wallet.earn`。
2. `CommandOutbox.compact()`（`assets/scripts/core/api/outbox/CommandOutbox.ts`）把它們併成一筆：保留**最後**一筆的 `seq`，另記 `merged: {fromSeq, firstIdemKey, count}`。
3. 上傳：`judgeBatch`（`server-cf/src/commands/BatchJudge.ts:120-128`）要求 `seq` 從 `ackedSeq+1` 逐筆連續，沒讀 `merged` → `INVALID_SCHEMA`。同一批每次重送都一樣，之後永遠傳不上去。

例：seq 1、2、3 併成 `{seq:3, merged:{fromSeq:1,count:3}}`，`ackedSeq=0` 時期望 1、拿到 3。

**建議**：伺服器判連號時，若有 `merged`，要求 `merged.fromSeq === expect`，下一個期望值為 `seq+1`；`fromSeq ≤ ackedSeq < seq`（部分已確認）要定規則（建議拒絕並回目前水位，客戶端合併只在未送出過的紀錄上做）。冪等鍵以整段處理。補兩支測試：合併後可收、重送不重複入帳。

## 二、新帳號水位是 0，清單不從 1 開始就被拒
**重現**
1. 單機玩一段時間（outbox 序號已到 N；或早期紀錄被合併）。
2. 首次接伺服器走 `save.full` 遷移。`PlayerAuthority.ts:645-683` 存下快照，但 `cmd_acked_seq` 只有 `/commands` 會寫（:410）。
3. 之後上傳，第一筆 `seq` > 1 → `INVALID_SCHEMA`。

**建議**：`save.full` 首次遷移時用客戶端帶的 `ackSeq`（快照已包含到哪一筆）初始化 `cmd_acked_seq`；客戶端送 `save.full` 時帶 outbox 目前最後序號，成功後 `ack()` 到該號。只在伺服器還沒有水位時接受，避免被用來跳號。

## 附帶（推論，未驗）
已同步的帳號重開新局後序號若歸零，低於水位的新命令會被當重送略過、客戶端再刪掉。建議重開新局不重設序號。

## 客戶端現況
公開版沒有伺服器位址，清單照樣累積；客戶端也還沒呼叫 `/save/full`。
