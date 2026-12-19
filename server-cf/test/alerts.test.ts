/**
 * PROG-2-12346：伺服器告警規則（SRV-11 doc_spec_1619 第 4 章，擴充 SRV-08 第 5 章）。
 * 先寫測試再實作（使用者 2026-12-13 規則）。
 * - 每條規則是純函式：輸入指標數字，輸出是否告警、等級、訊息、處理手冊小節。
 * - 能從 D1／KV 算的指標由 collectAlertMetrics 收集；要 Cloudflare 分析 API 的只留型別（不評估、列在 skipped）。
 * - 每 10 分鐘 Cron 跑一次，結果只走 safeLog，不寄信、不呼叫外部服務。
 */
import { env } from 'cloudflare:test';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { runScheduled } from '../src/worker';
import { CRON_REGRANT } from '../src/constants';
import {
    DEFAULT_ALERT_THRESHOLDS,
    checkCallbackFailures,
    checkE7xxShare,
    checkError5xxRate,
    checkFreeQuota,
    checkGrantPending,
    checkLlmBudget,
    checkQuotaMode,
    checkRegrantExhausted,
    checkReplayBacklog,
    checkReplayMismatch,
    collectAlertMetrics,
    evaluateAlerts,
    runAlertChecks,
} from '../src/ops/Alerts';
import { QUOTA_MODE_KV_KEY } from '../src/quota/degrade';
import { DEFAULT_DIALOGUE_POLICY } from '../src/dialogue/DialogueGateway';
import { FakeClock, uniq } from './helpers';

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const T = DEFAULT_ALERT_THRESHOLDS;

describe('預設門檻照 SRV-11 第 4 章', () => {
    it('門檻常數', () => {
        expect(T).toEqual({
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
        expect(Object.isFrozen(T)).toBe(true);
    });
});

describe('規則（純函式）', () => {
    it('抽樣重演不一致率：一天超過 1% 是 critical；連續 2 天超過 0.3% 是 warning', () => {
        expect(checkReplayMismatch({ days: [{ mismatches: 2, samples: 100 }] }).firing).toBe(true);
        expect(checkReplayMismatch({ days: [{ mismatches: 2, samples: 100 }] }).level).toBe('critical');
        // 剛好 1% 不算超過
        expect(checkReplayMismatch({ days: [{ mismatches: 1, samples: 100 }] }).firing).toBe(false);
        const sustained = checkReplayMismatch({ days: [{ mismatches: 4, samples: 1000 }, { mismatches: 5, samples: 1000 }] });
        expect(sustained).toMatchObject({ firing: true, level: 'warning' });
        // 只有一天超過 0.3% → 不告警
        expect(checkReplayMismatch({ days: [{ mismatches: 4, samples: 1000 }, { mismatches: 1, samples: 1000 }] }).firing).toBe(false);
        // 沒有抽樣 → 不告警
        expect(checkReplayMismatch({ days: [{ mismatches: 0, samples: 0 }] }).firing).toBe(false);
    });

    it('E7xx 比例：任一碼 1 小時內占請求 5% 以上', () => {
        const r = checkE7xxShare({ codeCounts: { E700: 5, E727: 1, E008: 50 }, requests: 100 });
        expect(r).toMatchObject({ firing: true, level: 'warning' });
        expect(r.message).toContain('E700');
        expect(r.message).not.toContain('E008');
        expect(r.message).not.toContain('E727');
        expect(checkE7xxShare({ codeCounts: { E700: 4 }, requests: 100 }).firing).toBe(false);
        expect(checkE7xxShare({ codeCounts: { E700: 4 }, requests: 0 }).firing).toBe(false);
    });

    it('LLM 預算：達每日預算 80% 是 warning，用完是 critical', () => {
        expect(checkLlmBudget({ used: 1599, dailyBudget: 2000 }).firing).toBe(false);
        expect(checkLlmBudget({ used: 1600, dailyBudget: 2000 })).toMatchObject({ firing: true, level: 'warning' });
        expect(checkLlmBudget({ used: 2000, dailyBudget: 2000 })).toMatchObject({ firing: true, level: 'critical' });
        expect(checkLlmBudget({ used: 5, dailyBudget: 0 }).firing).toBe(false);
    });

    it('金流回呼失敗：一天超過 3 筆', () => {
        expect(checkCallbackFailures({ e727Last24h: 3 }).firing).toBe(false);
        expect(checkCallbackFailures({ e727Last24h: 4 })).toMatchObject({ firing: true, level: 'warning' });
    });

    it('待發貨：任一筆 granted_pending 超過 30 分鐘', () => {
        expect(checkGrantPending({ pendingCount: 2, oldestAgeMs: 30 * MIN }).firing).toBe(false);
        expect(checkGrantPending({ pendingCount: 2, oldestAgeMs: 30 * MIN + 1 })).toMatchObject({ firing: true, level: 'critical' });
        expect(checkGrantPending({ pendingCount: 0, oldestAgeMs: 0 }).firing).toBe(false);
    });

    it('補發重試用完：任一筆', () => {
        expect(checkRegrantExhausted({ count: 0 }).firing).toBe(false);
        expect(checkRegrantExhausted({ count: 1 })).toMatchObject({ firing: true, level: 'critical' });
    });

    it('免費額度：任一項達 80%', () => {
        const r = checkFreeQuota({ items: [{ name: 'requests', used: 50, limit: 100 }, { name: 'd1Writes', used: 80, limit: 100 }] });
        expect(r).toMatchObject({ firing: true, level: 'warning' });
        expect(r.message).toContain('d1Writes');
        expect(checkFreeQuota({ items: [{ name: 'requests', used: 79, limit: 100 }] }).firing).toBe(false);
    });

    it('額度降級狀態：degraded 是 warning、exhausted 是 critical', () => {
        expect(checkQuotaMode({ mode: 'normal' }).firing).toBe(false);
        expect(checkQuotaMode({ mode: 'degraded' })).toMatchObject({ firing: true, level: 'warning' });
        expect(checkQuotaMode({ mode: 'exhausted' })).toMatchObject({ firing: true, level: 'critical' });
    });

    it('重演佇列積壓：全體超過 1 萬筆或最舊超過 1 小時', () => {
        expect(checkReplayBacklog({ pendingRows: 10_000, oldestAgeMs: HOUR }).firing).toBe(false);
        expect(checkReplayBacklog({ pendingRows: 10_001, oldestAgeMs: 0 }).firing).toBe(true);
        expect(checkReplayBacklog({ pendingRows: 1, oldestAgeMs: HOUR + 1 }).firing).toBe(true);
    });

    it('錯誤率：5 分鐘內 5xx 超過 2%', () => {
        expect(checkError5xxRate({ requests: 1000, errors5xx: 20 }).firing).toBe(false);
        expect(checkError5xxRate({ requests: 1000, errors5xx: 21 })).toMatchObject({ firing: true, level: 'critical' });
        expect(checkError5xxRate({ requests: 0, errors5xx: 0 }).firing).toBe(false);
    });

    it('門檻可調：傳入自訂門檻', () => {
        expect(checkCallbackFailures({ e727Last24h: 2 }, { ...T, callbackFailDaily: 1 }).firing).toBe(true);
    });

    it('每則告警附處理手冊小節（SRV-11 第 6 章）', () => {
        expect(checkGrantPending({ pendingCount: 1, oldestAgeMs: HOUR }).runbook).toContain('doc_spec_1619');
    });

    it('evaluateAlerts：缺的指標不評估，列在 skipped', () => {
        const out = evaluateAlerts({
            e727Last24h: 5,
            grantPending: { pendingCount: 0, oldestAgeMs: 0 },
            regrantExhausted: 0,
            llm: { used: 0, dailyBudget: 2000 },
            quotaMode: 'normal',
        });
        expect(out.results.map(r => r.rule).sort()).toEqual(['callbackFailures', 'grantPending', 'llmBudget', 'quotaMode', 'regrantExhausted']);
        expect(out.firing.map(r => r.rule)).toEqual(['callbackFailures']);
        expect(out.skipped.sort()).toEqual(['e7xxShare', 'error5xxRate', 'freeQuota', 'replayBacklog', 'replayMismatch']);
    });
});

// 用遠在未來的時鐘，避免和其他測試寫進 D1 的列混在同一個時間窗
const BASE = Date.UTC(2031, 0, 15, 12, 0, 0);

async function anomaly(code: string, at: number): Promise<void> {
    await env.DB.prepare('INSERT INTO anomaly_log (player_id, code, detail_json, created_at) VALUES (?, ?, ?, ?)').bind(uniq('p'), code, '{}', at).run();
}

async function ledger(state: string, createdAt: number, retry = 0): Promise<void> {
    await env.DB.prepare('INSERT INTO purchase_ledger (provider, receipt_id, player_id, product_id, state, retry_count, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
        .bind('google', uniq('r'), uniq('p'), 'alert_test', state, retry, createdAt, createdAt).run();
}

// purchase_ledger 的待發查詢不限時間窗，每個測試前清掉本檔寫的列
beforeEach(async () => {
    await env.DB.prepare("DELETE FROM purchase_ledger WHERE product_id = 'alert_test'").run();
});

describe('collectAlertMetrics（D1／KV）', () => {
    afterEach(async () => {
        await env.HOT.delete(QUOTA_MODE_KV_KEY);
    });

    it('從 anomaly_log、purchase_ledger、dialogue_stats、KV 算出指標', async () => {
        const now = BASE;
        // 近一小時：E700 兩筆、E727 一筆；兩小時前 E700 一筆（不算進一小時，但算進 24 小時重演不一致）
        await anomaly('E700', now - 10 * MIN);
        await anomaly('E700', now - 20 * MIN);
        await anomaly('E727', now - 30 * MIN);
        await anomaly('E700', now - 2 * HOUR);
        await anomaly('E750', now - 3 * HOUR);
        // 24 小時內 E727 另外三筆，25 小時前一筆
        for (const m of [2, 5, 20]) await anomaly('E727', now - m * HOUR);
        await anomaly('E727', now - 25 * HOUR);
        // 待發：45 分鐘前一筆、5 分鐘前一筆；已發貨的不算；重試 5 次還在等的一筆
        await ledger('granted_pending', now - 45 * MIN);
        await ledger('granted_pending', now - 5 * MIN);
        await ledger('granted', now - 2 * HOUR, 6);
        await ledger('granted_pending', now - 4 * HOUR, 5);
        const day = new Date(now).toISOString().slice(0, 10);
        await env.DB.prepare('INSERT INTO dialogue_stats (day, generated) VALUES (?, ?)').bind(day, 1700).run();
        await env.HOT.put(QUOTA_MODE_KV_KEY, 'degraded');

        const m = await collectAlertMetrics(env, now);
        expect(m.anomalyCodesLastHour).toEqual({ E700: 2, E727: 1 });
        expect(m.replayMismatchesLast24h).toBe(4);
        expect(m.e727Last24h).toBe(4);
        expect(m.grantPending).toEqual({ pendingCount: 3, oldestAgeMs: 4 * HOUR });
        expect(m.regrantExhausted).toBe(1);
        expect(m.llm).toEqual({ used: 1700, dailyBudget: DEFAULT_DIALOGUE_POLICY.globalDaily });
        expect(m.quotaMode).toBe('degraded');
    });

    it('沒有資料時全部為 0、模式 normal', async () => {
        const now = BASE + 400 * DAY;
        const m = await collectAlertMetrics(env, now);
        expect(m).toMatchObject({
            anomalyCodesLastHour: {},
            replayMismatchesLast24h: 0,
            e727Last24h: 0,
            grantPending: { pendingCount: 0, oldestAgeMs: 0 },
            regrantExhausted: 0,
            llm: { used: 0, dailyBudget: DEFAULT_DIALOGUE_POLICY.globalDaily },
            quotaMode: 'normal',
        });
    });
});

describe('runAlertChecks 與 Cron', () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('告警用 safeLog 輸出（critical → error、warning → warn），不帶玩家 id', async () => {
        const now = BASE + 800 * DAY;
        const pid = uniq('secretplayer');
        await env.DB.prepare('INSERT INTO purchase_ledger (provider, receipt_id, player_id, product_id, state, retry_count, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
            .bind('google', uniq('r'), pid, 'alert_test', 'granted_pending', 0, now - HOUR, now - HOUR).run();
        for (let i = 0; i < 4; i++) await anomaly('E727', now - (i + 1) * HOUR);
        const errors: string[] = [];
        const warns: string[] = [];
        const infos: string[] = [];
        vi.spyOn(console, 'error').mockImplementation((s: string) => { errors.push(s); });
        vi.spyOn(console, 'warn').mockImplementation((s: string) => { warns.push(s); });
        vi.spyOn(console, 'log').mockImplementation((s: string) => { infos.push(s); });

        const out = await runAlertChecks(env, now);
        expect(out.firing.map(r => r.rule).sort()).toEqual(['callbackFailures', 'grantPending']);
        const errLines = errors.map(s => JSON.parse(s) as Record<string, unknown>);
        expect(errLines).toContainEqual(expect.objectContaining({ level: 'error', event: 'alert', rule: 'grantPending', severity: 'critical' }));
        expect(warns.map(s => JSON.parse(s))).toContainEqual(expect.objectContaining({ level: 'warn', event: 'alert', rule: 'callbackFailures' }));
        const summary = infos.map(s => JSON.parse(s) as Record<string, unknown>).find(l => l.task === 'alerts');
        expect(summary).toMatchObject({ event: 'cron', firing: 2 });
        expect([...errors, ...warns, ...infos].join('\n')).not.toContain(pid);
    });

    it('每 10 分鐘 Cron 會跑告警檢查（沒設 Google Play 也跑）', async () => {
        const infos: string[] = [];
        vi.spyOn(console, 'log').mockImplementation((s: string) => { infos.push(s); });
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        vi.spyOn(console, 'error').mockImplementation(() => {});
        await runScheduled(CRON_REGRANT, env, { clock: new FakeClock(BASE + 1200 * DAY) });
        const summary = infos.map(s => JSON.parse(s) as Record<string, unknown>).find(l => l.task === 'alerts');
        expect(summary).toMatchObject({ event: 'cron', firing: 0 });
    });
});
