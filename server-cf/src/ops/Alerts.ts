/**
 * 伺服器告警規則（doc_spec_1619 SRV-11 第 4 章，擴充 doc_spec_1616 SRV-08 第 5 章；PROG-2-12346）。
 *
 * - 每條規則是純函式：輸入指標數字 → 是否告警、等級、訊息、處理手冊小節（SRV-11 第 6 章）。
 * - 門檻集中在 DEFAULT_ALERT_THRESHOLDS，可整包替換。
 * - collectAlertMetrics 只算得出 D1／KV 現有資料能算的指標；要 Cloudflare 分析 API 的
 *   （請求總數、5xx、免費額度用量、各 DO 的 pending_replay）只留型別，evaluateAlerts 會列在 skipped。
 * - runAlertChecks 只用 safeLog 輸出，不寄信、不呼叫外部服務（寄信通道由使用者設定，見任務卡備註）。
 *
 * Unity 對照：像 Crashlytics 的告警條件設定——規則本身是純資料判斷，收集與通知分開。
 */
import type { Env } from '../env';
import { safeLog } from '../log/redact';
import { DEFAULT_DIALOGUE_POLICY } from '../dialogue/DialogueGateway';
import { QUOTA_MODE_KV_KEY, parseQuotaMode, type QuotaMode } from '../quota/degrade';

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

export interface AlertThresholds {
    /** 抽樣重演不一致率：一天超過此值（critical） */
    replayMismatchDailyRate: number;
    /** 抽樣重演不一致率：連續 N 天都超過此值（warning） */
    replayMismatchSustainedRate: number;
    replayMismatchSustainedDays: number;
    /** 任一 E7xx 碼 1 小時內占請求比例 */
    e7xxHourlyShare: number;
    /** LLM 全域每日預算使用比例 */
    llmBudgetRatio: number;
    /** E727 一天超過幾筆 */
    callbackFailDaily: number;
    /** granted_pending 最久可待多久 */
    grantPendingMaxMs: number;
    /** purchase_ledger.retry_count 達此值算補發重試用完 */
    regrantRetryMax: number;
    /** 免費額度任一項用量比例 */
    freeQuotaRatio: number;
    /** 全體 pending_replay 筆數上限 */
    replayBacklogRows: number;
    /** 最舊 pending_replay 可待多久 */
    replayBacklogOldestMs: number;
    /** 5 分鐘內 5xx 比例 */
    error5xxRate: number;
}

/** SRV-11 第 4 章「初版」門檻 */
export const DEFAULT_ALERT_THRESHOLDS: Readonly<AlertThresholds> = Object.freeze({
    replayMismatchDailyRate: 0.01,
    replayMismatchSustainedRate: 0.003,
    replayMismatchSustainedDays: 2,
    e7xxHourlyShare: 0.05,
    llmBudgetRatio: 0.8,
    callbackFailDaily: 3,
    grantPendingMaxMs: 30 * MIN,
    regrantRetryMax: 5,
    freeQuotaRatio: 0.8,
    replayBacklogRows: 10_000,
    replayBacklogOldestMs: HOUR,
    error5xxRate: 0.02,
});

export type AlertRuleId =
    | 'replayMismatch'
    | 'e7xxShare'
    | 'llmBudget'
    | 'callbackFailures'
    | 'grantPending'
    | 'regrantExhausted'
    | 'freeQuota'
    | 'quotaMode'
    | 'replayBacklog'
    | 'error5xxRate';

export type AlertLevel = 'warning' | 'critical';

export interface AlertResult {
    rule: AlertRuleId;
    firing: boolean;
    level: AlertLevel;
    message: string;
    /** 處理手冊對應小節（SRV-11 第 6 章） */
    runbook: string;
}

const RUNBOOK = {
    replay: 'doc_spec_1619 §6 大量 E700',
    payment: 'doc_spec_1619 §6 玩家回報付費沒到',
    quota: 'doc_spec_1619 §6 免費額度用完',
    deploy: 'doc_spec_1619 §5.3 灰度與回退',
} as const;

function result(rule: AlertRuleId, firing: boolean, level: AlertLevel, message: string, runbook: string): AlertResult {
    return { rule, firing, level, message, runbook };
}

function pct(x: number): string {
    return `${(x * 100).toFixed(2)}%`;
}

// ── 指標型別 ──

/** 一天的抽樣重演結果。samples 目前沒有集中紀錄（在各 DO 內），要另外接 */
export interface ReplayDay {
    mismatches: number;
    samples: number;
}

export interface ReplayMismatchInput {
    /** 最新的一天在前 */
    days: readonly ReplayDay[];
}

export interface E7xxShareInput {
    /** 1 小時內各錯誤碼次數（非 E7 開頭的會被忽略） */
    codeCounts: Readonly<Record<string, number>>;
    /** 同 1 小時的請求總數（Workers 分析） */
    requests: number;
}

export interface LlmBudgetInput {
    used: number;
    dailyBudget: number;
}

export interface CallbackFailuresInput {
    e727Last24h: number;
}

export interface GrantPendingInput {
    pendingCount: number;
    /** 最舊一筆 granted_pending 從建立到現在的毫秒數；沒有則 0 */
    oldestAgeMs: number;
}

export interface RegrantExhaustedInput {
    count: number;
}

export interface FreeQuotaItem {
    /** requests、doRowsWritten、d1RowsWritten、kvWrites… */
    name: string;
    used: number;
    limit: number;
}

export interface FreeQuotaInput {
    items: readonly FreeQuotaItem[];
}

export interface QuotaModeInput {
    mode: QuotaMode;
}

export interface ReplayBacklogInput {
    /** 全體 DO 的 pending_replay 筆數 */
    pendingRows: number;
    oldestAgeMs: number;
}

export interface Error5xxInput {
    /** 5 分鐘內請求數與 5xx 數（Workers 分析） */
    requests: number;
    errors5xx: number;
}

// ── 規則 ──

export function checkReplayMismatch(input: ReplayMismatchInput, t: Readonly<AlertThresholds> = DEFAULT_ALERT_THRESHOLDS): AlertResult {
    const rates = input.days.map(d => (d.samples > 0 ? d.mismatches / d.samples : 0));
    const today = rates[0] ?? 0;
    if (today > t.replayMismatchDailyRate) {
        return result('replayMismatch', true, 'critical', `抽樣重演不一致率 ${pct(today)}，超過一天 ${pct(t.replayMismatchDailyRate)}`, RUNBOOK.replay);
    }
    const recent = rates.slice(0, t.replayMismatchSustainedDays);
    if (recent.length >= t.replayMismatchSustainedDays && recent.every(r => r > t.replayMismatchSustainedRate)) {
        return result('replayMismatch', true, 'warning', `抽樣重演不一致率連續 ${t.replayMismatchSustainedDays} 天超過 ${pct(t.replayMismatchSustainedRate)}`, RUNBOOK.replay);
    }
    return result('replayMismatch', false, 'warning', `抽樣重演不一致率 ${pct(today)}`, RUNBOOK.replay);
}

export function checkE7xxShare(input: E7xxShareInput, t: Readonly<AlertThresholds> = DEFAULT_ALERT_THRESHOLDS): AlertResult {
    if (input.requests <= 0) return result('e7xxShare', false, 'warning', '1 小時內沒有請求', RUNBOOK.replay);
    const over = Object.entries(input.codeCounts)
        .filter(([code, n]) => /^E7\d\d$/.test(code) && n / input.requests >= t.e7xxHourlyShare)
        .sort((a, b) => b[1] - a[1])
        .map(([code, n]) => `${code} ${pct(n / input.requests)}`);
    return over.length > 0
        ? result('e7xxShare', true, 'warning', `1 小時內占請求 ${pct(t.e7xxHourlyShare)} 以上：${over.join('、')}`, RUNBOOK.replay)
        : result('e7xxShare', false, 'warning', 'E7xx 比例正常', RUNBOOK.replay);
}

export function checkLlmBudget(input: LlmBudgetInput, t: Readonly<AlertThresholds> = DEFAULT_ALERT_THRESHOLDS): AlertResult {
    if (input.dailyBudget <= 0) return result('llmBudget', false, 'warning', '未設定 LLM 每日預算', RUNBOOK.quota);
    const ratio = input.used / input.dailyBudget;
    const msg = `LLM 全域每日預算已用 ${input.used}／${input.dailyBudget}（${pct(ratio)}）`;
    if (ratio >= 1) return result('llmBudget', true, 'critical', `${msg}，已用完（新生成回 E772）`, RUNBOOK.quota);
    return result('llmBudget', ratio >= t.llmBudgetRatio, 'warning', msg, RUNBOOK.quota);
}

export function checkCallbackFailures(input: CallbackFailuresInput, t: Readonly<AlertThresholds> = DEFAULT_ALERT_THRESHOLDS): AlertResult {
    return result('callbackFailures', input.e727Last24h > t.callbackFailDaily, 'warning', `24 小時內金流回呼驗證失敗（E727）${input.e727Last24h} 筆`, RUNBOOK.payment);
}

export function checkGrantPending(input: GrantPendingInput, t: Readonly<AlertThresholds> = DEFAULT_ALERT_THRESHOLDS): AlertResult {
    const firing = input.pendingCount > 0 && input.oldestAgeMs > t.grantPendingMaxMs;
    return result('grantPending', firing, 'critical', `待發貨 ${input.pendingCount} 筆，最久 ${Math.floor(input.oldestAgeMs / MIN)} 分鐘`, RUNBOOK.payment);
}

export function checkRegrantExhausted(input: RegrantExhaustedInput, t: Readonly<AlertThresholds> = DEFAULT_ALERT_THRESHOLDS): AlertResult {
    return result('regrantExhausted', input.count > 0, 'critical', `補發重試達 ${t.regrantRetryMax} 次仍未發貨 ${input.count} 筆`, RUNBOOK.payment);
}

export function checkFreeQuota(input: FreeQuotaInput, t: Readonly<AlertThresholds> = DEFAULT_ALERT_THRESHOLDS): AlertResult {
    const over = input.items.filter(i => i.limit > 0 && i.used / i.limit >= t.freeQuotaRatio).map(i => `${i.name} ${pct(i.used / i.limit)}`);
    return over.length > 0
        ? result('freeQuota', true, 'warning', `免費額度達 ${pct(t.freeQuotaRatio)}：${over.join('、')}`, RUNBOOK.quota)
        : result('freeQuota', false, 'warning', '免費額度正常', RUNBOOK.quota);
}

export function checkQuotaMode(input: QuotaModeInput): AlertResult {
    if (input.mode === 'exhausted') return result('quotaMode', true, 'critical', '額度模式 exhausted：A 級也暫停（429／E008）', RUNBOOK.quota);
    if (input.mode === 'degraded') return result('quotaMode', true, 'warning', '額度模式 degraded：B 級命令暫不收、台詞只用本機包', RUNBOOK.quota);
    return result('quotaMode', false, 'warning', '額度模式 normal', RUNBOOK.quota);
}

export function checkReplayBacklog(input: ReplayBacklogInput, t: Readonly<AlertThresholds> = DEFAULT_ALERT_THRESHOLDS): AlertResult {
    const firing = input.pendingRows > t.replayBacklogRows || input.oldestAgeMs > t.replayBacklogOldestMs;
    return result('replayBacklog', firing, 'warning', `重演佇列 ${input.pendingRows} 筆，最舊 ${Math.floor(input.oldestAgeMs / MIN)} 分鐘`, RUNBOOK.replay);
}

export function checkError5xxRate(input: Error5xxInput, t: Readonly<AlertThresholds> = DEFAULT_ALERT_THRESHOLDS): AlertResult {
    if (input.requests <= 0) return result('error5xxRate', false, 'critical', '5 分鐘內沒有請求', RUNBOOK.deploy);
    const rate = input.errors5xx / input.requests;
    return result('error5xxRate', rate > t.error5xxRate, 'critical', `5 分鐘內 5xx 比例 ${pct(rate)}`, RUNBOOK.deploy);
}

// ── 評估 ──

/** 所有指標都可缺；缺的規則不評估，列在 skipped */
export interface AlertMetrics {
    replayMismatch?: ReplayMismatchInput;
    e7xx?: E7xxShareInput;
    llm?: LlmBudgetInput;
    e727Last24h?: number;
    grantPending?: GrantPendingInput;
    regrantExhausted?: number;
    freeQuota?: FreeQuotaInput;
    quotaMode?: QuotaMode;
    replayBacklog?: ReplayBacklogInput;
    error5xx?: Error5xxInput;
}

export interface AlertEvaluation {
    results: AlertResult[];
    firing: AlertResult[];
    skipped: AlertRuleId[];
}

export function evaluateAlerts(m: AlertMetrics, t: Readonly<AlertThresholds> = DEFAULT_ALERT_THRESHOLDS): AlertEvaluation {
    const results: AlertResult[] = [];
    const skipped: AlertRuleId[] = [];
    const run = <I>(rule: AlertRuleId, input: I | undefined, fn: (i: I) => AlertResult): void => {
        if (input === undefined) skipped.push(rule);
        else results.push(fn(input));
    };
    run('replayMismatch', m.replayMismatch, i => checkReplayMismatch(i, t));
    run('e7xxShare', m.e7xx, i => checkE7xxShare(i, t));
    run('llmBudget', m.llm, i => checkLlmBudget(i, t));
    run('callbackFailures', m.e727Last24h, i => checkCallbackFailures({ e727Last24h: i }, t));
    run('grantPending', m.grantPending, i => checkGrantPending(i, t));
    run('regrantExhausted', m.regrantExhausted, i => checkRegrantExhausted({ count: i }, t));
    run('freeQuota', m.freeQuota, i => checkFreeQuota(i, t));
    run('quotaMode', m.quotaMode, i => checkQuotaMode({ mode: i }));
    run('replayBacklog', m.replayBacklog, i => checkReplayBacklog(i, t));
    run('error5xxRate', m.error5xx, i => checkError5xxRate(i, t));
    return { results, firing: results.filter(r => r.firing), skipped };
}

// ── 收集（D1／KV 現有資料） ──

export interface CollectedAlertMetrics extends AlertMetrics {
    /** anomaly_log 近 1 小時各代碼筆數（E7xx 比例的分子；分母要 Workers 分析） */
    anomalyCodesLastHour: Record<string, number>;
    /** anomaly_log 近 24 小時 E700＋E750 筆數（不一致率的分子；分母抽樣數在各 DO 內） */
    replayMismatchesLast24h: number;
    e727Last24h: number;
    grantPending: GrantPendingInput;
    regrantExhausted: number;
    llm: LlmBudgetInput;
    quotaMode: QuotaMode;
}

export async function collectAlertMetrics(env: Env, now: number, t: Readonly<AlertThresholds> = DEFAULT_ALERT_THRESHOLDS): Promise<CollectedAlertMetrics> {
    const db = env.DB;
    const day = new Date(now).toISOString().slice(0, 10);
    const [codes, mismatch, e727, pending, exhausted, llm] = await db.batch([
        db.prepare('SELECT code, COUNT(*) AS n FROM anomaly_log WHERE created_at > ? AND created_at <= ? GROUP BY code').bind(now - HOUR, now),
        db.prepare("SELECT COUNT(*) AS n FROM anomaly_log WHERE code IN ('E700','E750') AND created_at > ? AND created_at <= ?").bind(now - DAY, now),
        db.prepare("SELECT COUNT(*) AS n FROM anomaly_log WHERE code = 'E727' AND created_at > ? AND created_at <= ?").bind(now - DAY, now),
        db.prepare("SELECT COUNT(*) AS n, MIN(created_at) AS oldest FROM purchase_ledger WHERE state = 'granted_pending' AND created_at <= ?").bind(now),
        db.prepare("SELECT COUNT(*) AS n FROM purchase_ledger WHERE state = 'granted_pending' AND retry_count >= ?").bind(t.regrantRetryMax),
        db.prepare('SELECT generated FROM dialogue_stats WHERE day = ?').bind(day),
    ]);
    const anomalyCodesLastHour: Record<string, number> = {};
    for (const r of codes.results as Array<{ code: string; n: number }>) anomalyCodesLastHour[r.code] = Number(r.n);
    const count = (res: D1Result): number => Number((res.results[0] as { n?: number } | undefined)?.n ?? 0);
    const p = pending.results[0] as { n: number; oldest: number | null } | undefined;
    const pendingCount = Number(p?.n ?? 0);
    let mode: QuotaMode | undefined;
    try {
        mode = parseQuotaMode(await env.HOT.get(QUOTA_MODE_KV_KEY));
    } catch {
        mode = undefined;
    }
    return {
        anomalyCodesLastHour,
        replayMismatchesLast24h: count(mismatch),
        e727Last24h: count(e727),
        grantPending: { pendingCount, oldestAgeMs: pendingCount > 0 && p?.oldest != null ? Math.max(0, now - Number(p.oldest)) : 0 },
        regrantExhausted: count(exhausted),
        llm: { used: Number((llm.results[0] as { generated?: number } | undefined)?.generated ?? 0), dailyBudget: DEFAULT_DIALOGUE_POLICY.globalDaily },
        quotaMode: mode ?? parseQuotaMode(env.QUOTA_MODE) ?? 'normal',
    };
}

/** Cron 用：收集 → 評估 → safeLog（critical 走 error、warning 走 warn），最後一行摘要 */
export async function runAlertChecks(env: Env, now: number, t: Readonly<AlertThresholds> = DEFAULT_ALERT_THRESHOLDS): Promise<AlertEvaluation> {
    const metrics = await collectAlertMetrics(env, now, t);
    const out = evaluateAlerts(metrics, t);
    for (const a of out.firing) {
        safeLog(a.level === 'critical' ? 'error' : 'warn', 'alert', { rule: a.rule, severity: a.level, message: a.message, runbook: a.runbook });
    }
    safeLog('info', 'cron', {
        task: 'alerts',
        firing: out.firing.length,
        skipped: out.skipped,
        anomalyCodesLastHour: metrics.anomalyCodesLastHour,
        replayMismatchesLast24h: metrics.replayMismatchesLast24h,
    });
    return out;
}
