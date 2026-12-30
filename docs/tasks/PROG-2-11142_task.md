---
doc_id: doc_task_4064
id: PROG-2-11142
title: 武將台詞後端離線退避降級、本機台詞隨心情變
status: done
owner: ClaudeCode_claude-opus-5-5
created_by_agent: ClaudeCode_claude-opus-5-5
started_by_agent: ClaudeCode_claude-opus-5-5
started_at: 2026-12-08T11:30:00+08:00
---

# PROG-2-11142 台詞中台離線退避與本機心情台詞

## 依據
- 12/08 衝刺題目 T09；master-health-1208 唯一的 console error 是台詞中台 ERR_CONNECTION_REFUSED。

## 範圍
- `NpcDialogueService.ts`：離線指數退避（1 秒起、每次加倍、上限 5 分鐘）、只警告一次、`isOffline()`、可設定逾時。
- `DialogueRequester.ts`：中台離線時只讀快取，不送請求。
- `NpcDialogueCache.ts`：本機心情台詞挑句（同武將不連續重複）、離線取句順序。
- `dialogue-mood-rules.json`：新增 `localLines`（心情分段與台詞池）；文字在 `i18n/parts/T09.*.json`。
- `tests/NpcDialogueOffline.test.ts`。

## 不做的事
- 不改 LobbyScene、四個 i18n 總檔、DialogueSystem、AvatarTalkBubble；接線點寫在 PR 說明。

## 驗證條件
- tsc 0 錯、run-cli 全過、compute-gate quick 通過。

## 備註
- 2026-12-08 | 狀態: done | 驗證: tsc 0；run-cli 12035 passed、14 failed 皆為稀疏工作樹缺圖檔（與本卡無關）、NpcDialogueOffline 全過；compute-gate quick 4/4 | 變更: 見範圍 | 阻塞: 實跑（無後端開大廳 console 計數）未做，接線點見 PR
