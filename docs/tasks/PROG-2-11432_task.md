---
task_id: PROG-2-11432
status: done
started_by_agent: ClaudeCode_claude-opus-5-5
started_at: 2026-12-09T23:30:00+08:00
---

# [PROG-2-11432] 攻擊前搖補齊（弓兵、騎兵）最小版

## 目標

- 依 `night-1209/feel-move-attack.md` 攻擊審計缺口：弓兵與騎兵目前沒有出手前搖（`playAttackJuice` 把兩者排除在 lunge 之外）。
- 最小版：弓兵與騎兵也套用既有三段緩動的「預備後拉 → 出手前衝 → 收招」位移，純畫面位移。
- 減少動態（`loadReduceMotionPref()`）開啟時，新增的弓兵／騎兵前搖不播。

## 不做

- 不改傷害、判定時間、頓格（hitStop）時序與核心數值。
- 不改騎兵 3D 衝鋒（`playCavalryChargeAnimation`）與 bump／recoil 路徑。
- 不改 `battle-juice.json` 既有步兵參數。

## 驗收

- `tsc -p tsconfig.test.json --noEmit` 錯誤數為 0。
- 單元測試覆蓋：弓兵／騎兵取得前搖參數；減少動態時不取得。
- compute-gate standard 通過。

## notes

- 2026-12-09 | 狀態: in-progress | 變更: BattleJuice.ts 新增 shouldPlayAttackLunge；UnitRenderer.playAttackJuice 弓兵騎兵補前搖；測試 1 組 | 阻塞: 無
- 2026-12-09 | 狀態: done | 驗證: tsc 0 錯、test:unit ALL PASS 13378、compute-gate standard 16/16 | 變更: 草稿 PR | 阻塞: 無
