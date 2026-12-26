# R16 年齡判定抽純函式（commit 6282ba4c8b，基準 origin/cloud/stack-1228-a；未 push，worktree scratchpad/wt-age）
- 新增 assets/scripts/shared/rules/AgeGate.ts（零 import，附 .meta 與資料夾 .meta）：ADULT_ONLY_AGE、isAdultAge、isAtLeast。
- AdultGate.ts 改為 import 後轉出；呼叫端與名稱未動（提親、送酒等原本就走 AdultGate）。
- 收斂：LifeBonds、LifeBondStages、MilestonePick 改用 isAtLeast（即原本的 (age ?? 0) >= min），門檻值照舊。
- 既有行為（保留未改）：婚戀三處會放行 Infinity 與數字字串 '18'，主閘不放行。
- 未動：localserver、nurture、shared/family、配表、server/。
- 驗證：改前改後邊界探針輸出相同（wk/age-before.txt、age-after.txt）；新增 tests/AgeGate.test.ts。
- 指紋/RULE_VER 一致、check-server-imports 通過、tsc 0 錯；相關 9 套件全過。全套未跑。
