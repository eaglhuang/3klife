// @spec-source → 每日靈玉 DailyJadeSources、連線券 SupportTicketSources（補發冷啟動獎勵表未載入而漏掉的份）
/**
 * LoginMakeupSources — 漏發登入獎勵的補發清單（純函式，不依賴 cc）。
 *
 * 依據只有現有存檔：loginStreak 推得出「目前連登區段每天都有登入」，缺 grantKey 就是漏發。
 * 沿用原 grantKey，重跑由 reward.claim 冪等擋下；不加任何存檔欄位。
 * 發放紀錄只留最近 REWARD_GRANT_LIMIT 筆（先進先出），滿了之後「沒有鍵」不代表沒發過。
 */
import { REWARD_GRANT_LIMIT, type StoredGrant } from '../../shared/reward/RewardRules';
import { dailyJadeClaims } from './DailyJadeSources';
import type { LoginStreakState } from './LoginStreak';
import { loginTicketClaim, type SupportTicketClaim } from './SupportTicketSources';

/** 起算日（UTC+8）＝功能加入日的隔天：加入當天玩家那時是否拿得到不確定，不補 */
export const DAILY_JADE_SINCE = '2026-12-23';
export const LOGIN_TICKET_SINCE = '2026-11-23';
/** 補發請求的 source.ref 前綴；reward.claim 會把它寫進該筆紀錄的稽核 trace */
export const MAKEUP_REF_PREFIX = 'makeup:';
export const MAKEUP_TRACE_PREFIX = 'MAKEUP ';

/** 這些鍵在「登入當天」寫入，日期可當寫入時間用（補發寫的除外） */
const LOGIN_KEY = /^(?:daily-jade:(?:login|streak)|support-ticket:login):(\d{4}-\d{2}-\d{2})$/;

function isMakeupGrant(grant: StoredGrant): boolean {
    const plan = grant.result.plan;
    return Array.isArray(plan) && plan.some((line: { trace?: string[] }) => line.trace?.some((t) => t.startsWith(MAKEUP_TRACE_PREFIX)));
}

/**
 * 紀錄沒滿：什麼都沒被擠掉，回空字串（任何日期都可判定）。
 * 滿了：只有晚於「仍保留的正常登入鍵」日期的日子，鍵一定還在；沒有這種鍵回 null（一律不補）。
 */
function trustedAfter(grants: readonly StoredGrant[]): string | null {
    if (grants.length < REWARD_GRANT_LIMIT) return '';
    let oldest: string | null = null;
    for (const grant of grants) {
        const day = LOGIN_KEY.exec(grant.key)?.[1];
        if (day && !isMakeupGrant(grant) && (oldest === null || day < oldest)) oldest = day;
    }
    return oldest;
}

const addDays = (day: string, n: number): string => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** 目前連登區段裡、今天以前、紀錄裡沒有鍵的登入獎勵（今天的份走正常登入流程） */
export function loginMakeupClaims(streak: Readonly<LoginStreakState>, grants: readonly StoredGrant[], jadeEnabled = true): SupportTicketClaim[] {
    const today = streak.lastLoginDay;
    const after = trustedAfter(grants);
    if (today === null || after === null) return [];
    const have = new Set(grants.map((g) => g.key));
    const claims: SupportTicketClaim[] = [];
    // 從最舊的日子排起；區段起點早於功能加入日的部分直接跳過
    for (let back = streak.consecutiveDays - 1; back > 0; back--) {
        const day = addDays(today, -back);
        if (day <= after) continue;
        const index = streak.consecutiveDays - back;
        const due: SupportTicketClaim[] = [];
        if (jadeEnabled && day >= DAILY_JADE_SINCE) due.push(...dailyJadeClaims(index, day));
        const ticket = day >= LOGIN_TICKET_SINCE ? loginTicketClaim(index, day) : null;
        if (ticket) due.push(ticket);
        for (const claim of due) {
            if (!have.has(claim.grantKey)) claims.push({ ...claim, source: { kind: claim.source.kind, ref: `${MAKEUP_REF_PREFIX}${day}` } });
        }
    }
    return claims;
}
