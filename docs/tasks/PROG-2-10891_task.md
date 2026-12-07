---
id: PROG-2-10891
title: 名將專屬殼戰法 6～10 條落地（止啼／奉孝／狼顧／梟姬／工甲）
status: done
owner: ClaudeCode_claude-opus-5-5
created_by_agent: ClaudeCode_claude-opus-5-5
started_by_agent: ClaudeCode_claude-opus-5-5
started_at: 2026-12-07T10:00:00+08:00
doc_id: doc_task_3898
---

# PROG-2-10891 名將專屬殼戰法 6～10 條落地

## 依據
- 使用者 2026-12-05 裁決「25 條殼戰法先做名將專屬 10 條」。
- 草案來源：`side-session-notes/.../audit-1205/integ-verify/shell-tactics-top10.md` 第 6～10 條。
- 第 1～5 條由另一代理負責（龍膽、都督、神威、虎痴、惡來），本卡不碰其函式與資料。

## 範圍（逐條，決策點照草案建議預設）
- 6 止啼符 `tally-zhi-ti`：既有被動 backRowDamage（敵方後排兩列 ×1.5）已接線；補可施放的傷害型招式 profile，VFX 歸衝鋒組，`reusesProfile: true`。
- 10 工甲符 `tally-gong-jia`：既有被動（穿透 30%、連擊）已接線；補傷害型招式 profile，VFX 歸箭雨組，`reusesProfile: true`；連擊上限依草案 A 由 3 層改為 2 層（第 2 擊起每擊 +20%，封頂 +40%）。
- 7 奉孝符、8 狼顧符、9 梟姬符：效果已由 TallyPassive 被動接線（陣亡全場混亂、每回合策反、相鄰額外攻擊），無主動招式，維持殼（不可施放）；本卡補被動單元測試。
- 9 梟姬符的草案 A 為 60% 額外攻擊，與規格原文「攻擊次數 +1」及既有實作不同，未改，見 PR 說明。
- 8 狼顧符的草案 A 為每回合混亂，與既有「每回合策反」衝突，未改，見 PR 說明。

## 驗收
- 單元測試（tests/TigerTallyShellTactics6to10.test.ts、TallyGongJiaCombo 更新）通過。
- `npx tsc -p tsconfig.test.json --noEmit` 錯誤數 0。
- 不改五路對撞、小兵只打同路正面等核心規則。

## 待裁定
- 狼顧符：既有「策反」與規格「叛變」是否保留、草案 A「混亂」是否另加。
- 梟姬符：額外攻擊是否改為 60% 傷害。
- 奉孝、狼顧、梟姬是否要有主動招式（目前無）。
- 止啼「後排」是否限同一路（目前採敵方陣營後兩列，不跨路）。

## notes
- 2026-12-07 | in-progress | 上鎖完成 | 開工 | 無
- 2026-12-07 | done | tsc 0 錯；run-cli ALL PASS 11415；cutinSupport.ts:99 改 Array.from（IterableSpreadGuard）；TigerTallySpecTactics 計數 13／21 | 6、10 上線；7、8、9 維持殼（效果在被動） | 待 PM：狼顧混亂vs策反、梟姬60%、止啼後排跨路
