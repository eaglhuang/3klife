---
id: PROG-2-12214
title: 學府敏學特質接進買戰法（記點與學費折扣）
status: done
owner: ClaudeCode_claude-sonnet-5-5
created_by_agent: ClaudeCode_claude-sonnet-5-5
started_by_agent: ClaudeCode_claude-sonnet-5-5
started_at: 2026-12-13T10:00:00+08:00
doc_id: pending
---

# PROG-2-12214 學府敏學特質接進買戰法

## 依據
- 規格 學府培育機制拆解_賽馬娘對照 §2「敏學：學識學費 −10%」；原本只有型別與存檔，沒人記點也沒折扣。

## 範圍
- `academy-quicklearn-config.json` 新增 `tuitionDiscountPct`（速學 5、敏學 10）；`quickLearnDiscountPct(tier)`。
- `quoteTacticPrice` 新增選填 `quickLearnPct`（不傳時與舊版相同）；`purchaseTacticWithKnowledge` 轉傳。
- `KnowledgeShopState.quickLearn`（選填）：`buyTactic` 依等級折學費，成功後以提示級數 `recordSkillLearned` 記點。
- `KnowledgeShopViewModel.quickLearn` 與 `onBuy` payload `quickLearnAfter`。
- 沒有新增畫面文字。

## 交給 flowguard
- 建商店 view model 時帶 `quickLearn: snapshot.quickLearn`；`onBuy` 收到 `quickLearnAfter` 後寫回 `snapshot.quickLearn`。
- 換季呼叫既有 `resetSeason(snapshot.quickLearn)`。
- 敏學升級時（tier 變高）在紀事或彈窗提示，文案走 i18n-requests。
