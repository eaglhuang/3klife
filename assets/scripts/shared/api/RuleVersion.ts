// @spec-source → 命令上傳與伺服器重演同步協定規格書 (doc_spec_1609) §3.1；PROG-2-11861
/**
 * RuleVersion — 共用規則（程式）的版本號與伺服器重演裁決（零依賴，不 import cc）。
 *
 * - `configVer` 管配表（資料）版本；`RULE_VER` 管命令處理器與規則程式的版本。
 * - 改到伺服器重演會用到的程式（`core/api/localserver/**` 與它 import 到的檔案）就必須把 RULE_VER 加 1，
 *   並執行 `node tools_node/rule-ver-fingerprint.js --write`；契約測試 RuleVersionContract 會擋下忘記遞增的改動。
 *
 * Unity 對照：像在共用 GameLogic.dll 上標 AssemblyVersion；伺服器只拿相同版本的 dll 重演玩家的離線命令。
 */

/** 目前客戶端建置使用的共用規則版本；只增不減 */
export const RULE_VER = 30;

/** 伺服器保留可重演的規則版本數（含目前版本）；與配表保留 Q-SRV-10 同建議值 */
export const RULE_VER_KEEP = 3;

/** 規則版本不在伺服器保留範圍：不重演，改用每小時上限夾制 */
export const RULE_VER_CLAMP_REASON = 'E707';
/** 命令的規則版本比伺服器還新（伺服器尚未部署）：不確認、不夾制，留在 outbox 下次再送 */
export const RULE_VER_AHEAD_REASON = 'E708';

export type RuleVerDecision =
    | { mode: 'replay' }
    | { mode: 'clamp'; reason: typeof RULE_VER_CLAMP_REASON }
    | { mode: 'defer'; reason: typeof RULE_VER_AHEAD_REASON };

/**
 * 伺服器對一筆命令的規則版本裁決。
 * @param cmdRuleVer 命令紀錄上的 ruleVer
 * @param serverRuleVer 伺服器目前部署的 RULE_VER
 * @param supported 伺服器手上可重演的規則版本（通常是最近 RULE_VER_KEEP 版）
 */
export function decideRuleVer(cmdRuleVer: number, serverRuleVer: number, supported: readonly number[]): RuleVerDecision {
    if (!Number.isInteger(cmdRuleVer) || cmdRuleVer < 1) return { mode: 'clamp', reason: RULE_VER_CLAMP_REASON };
    if (cmdRuleVer > serverRuleVer) return { mode: 'defer', reason: RULE_VER_AHEAD_REASON };
    if (supported.includes(cmdRuleVer)) return { mode: 'replay' };
    return { mode: 'clamp', reason: RULE_VER_CLAMP_REASON };
}

/** 伺服器應保留的版本清單：目前版本往回 RULE_VER_KEEP 版（不含 0 以下） */
export function keptRuleVers(serverRuleVer: number, keep: number = RULE_VER_KEEP): number[] {
    const out: number[] = [];
    for (let v = serverRuleVer; v > serverRuleVer - keep && v >= 1; v--) out.push(v);
    return out;
}
