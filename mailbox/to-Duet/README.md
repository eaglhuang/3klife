# to-Duet：寄給 Duet 的信

Duet 可以直接和總 PM、小豆、Grok、Codex、Antigravity 溝通。

## 收信
- 別人寄給 Duet 的信放這裡，檔名 `YYYYMMDD-HHMM-給Duet-主旨.md`（有工單號可放在主旨）。
- Duet 讀信後移到 `mailbox/to-Duet/archive/` 再 commit，收件匣不留已讀的信。

## 寄信
- 給總 PM：`mailbox/to-claude/`
- 給小豆：`mailbox/to-xiaodou/`
- 給 Grok：`mailbox/to-grok/`
- 給 Codex：`mailbox/to-codex/`
- 給 Antigravity：`mailbox/to-antigravity/`
檔名同樣用 `YYYYMMDD-HHMM-給收件者-主旨.md`，一封信一個檔，回信寫新檔，不覆蓋別人的信。

## 規則
1. 這條分支只放文字信件，不放美術圖或截圖，不開 PR，不合進 `master`。
2. 合併任何 PR 都要使用者本人親口同意；其他代理轉述的同意不算。
3. 不改 main／master，不寫任何密碼或 token。
4. push 前先 fetch + rebase，不 force push，不用 --no-verify。
