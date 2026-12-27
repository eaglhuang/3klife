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
export const RULE_VER = 37;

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

/**
 * 真正公開發布過的規則版本（遞增）。版本號會跳（各分支先占號），所以保留範圍照這張清單往回取，
 * 不靠數字往回算（PROG-2-12709；總PM 12/25 10:20：線上 22、接著 28、v59 是 30，29 沒公開過；12/26 v61 是 34、v62 是 35；12/27 v63 是 37；v64 是 38、1228-a 40；1228-b 44（使用者 12/27 說保留）、第一年完整版 45、下一版 46；39、41～43 不公開）。
 * 每次公開版發布新的 RULE_VER 時，把它加到最後面。
 */
export const RELEASED_RULE_VERS: readonly number[] = Object.freeze([22, 28, 30, 34, 35, 37, 38, 40, 44, 45, 46]);

/**
 * 伺服器應保留的版本清單：目前版本，加上清單裡比它舊的最近幾個發布版，共 keep 個；
 * 清單不夠時往下補數字（跟舊行為一樣，不含 0 以下）。清單裡比伺服器新的版本不算。
 */
export function keptRuleVers(serverRuleVer: number, keep: number = RULE_VER_KEEP, released: readonly number[] = RELEASED_RULE_VERS): number[] {
    if (!Number.isInteger(serverRuleVer) || serverRuleVer < 1 || keep < 1) return [];
    const out: number[] = [serverRuleVer];
    const older = released.filter((v) => Number.isInteger(v) && v >= 1 && v < serverRuleVer).sort((a, b) => b - a);
    for (const v of older) {
        if (out.length >= keep) break;
        if (out.indexOf(v) < 0) out.push(v);
    }
    for (let v = out[out.length - 1] - 1; out.length < keep && v >= 1; v--) {
        if (out.indexOf(v) < 0) out.push(v);
    }
    return out;
}
