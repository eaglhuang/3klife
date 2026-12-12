---
task_id: PROG-2-11455
status: done
started_at: 2026-12-09T22:30:00+08:00
started_by_agent: ClaudeCode_claude-sonnet-5-5
lock_status: locked (ClaudeCode_claude-sonnet-5-5, 2026-12-09)
---

# [PROG-2-11455] 限定召喚抽出全是 SR 且大量重複：候選池只有 21 位、沒有 R

## 範圍
- 根因：限定池候選只取 gacha-config 的 candidateIds（21 位名將，全是 SR 以上），R 桶是空的，擲到 R（87%）時改往 SR 取，十連幾乎全 SR，21 人池重複多。
- 修法：限定池抽取候選改用全武將名冊（candidateIds 只當焦點名單），抽取邏輯加「同一輪不重複」。
- 測試：tests/GachaLimitedDistribution.test.ts（10000 抽分布）。

## 不做
- 不改名將池／紅顏池的計價順序（另一張卡）。

## notes
- 2026-12-09 | 狀態: done | 驗證: 針對性 GachaDraw 14/14、GachaPullCurrency 8/8、GachaApi 9/9；稀疏工作樹缺 packages，全量 tsc／gate 以 CI 為準 | 變更: gacha-config limited-pool candidateIds 清空（＝全名冊）、GachaDraw 加 exclude 同輪不重複、LocalGachaService 傳入、tests/GachaDraw.test.ts 加 4 項 | 鎖: 已解鎖。
- 模擬 1000 個十連：修前 SSR 3.3%／SR 96.7%／R 0%、21 種角色、100% 十連有重複；修後 SSR 3.29%／SR 11.49%／R 85.22%、213 種角色、十連重複 0%、平均 SR 以上 1.48 張。
