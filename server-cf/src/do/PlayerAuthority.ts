/**
 * PlayerAuthority：每位玩家一個 Durable Object（SQLite），名稱＝playerId（doc_spec_1617 SRV-09 第 2 章）。
 *
 * - 建構時跑 DO 遷移（schema.ts，meta.schema_ver，可重入）。PROG-2-11665
 * - 第 3 層限流：冷卻鎖 → 令牌桶 → 同時進行中上限（SRV-10 第 4.2 節）；pay、llm 的冷卻寫進 DO 儲存。
 * - PROG-2-11668：`/cmd` 收 A 級命令（M1 只有 gems 的 wallet.spend）、`/query` 的 wallet.balance、
 *   `/save/pull`、`/save/full`；錢包只經 SqlWalletPort 改（每筆有帳本）；冪等存 SQL `idempotency` 表；
 *   A 級命令推進 `aRev`、不推進 `saveRev`（SRV-01 第 5.1 節）。內部 RPC：`grant`（發貨）、`rebuildWallet`（SRV-11 第 2.1 節）。
 * - PROG-2-11669：`/commands` 收 B 級命令批次（M2：記錄＋每小時上限，見 commands/BatchJudge.ts）；不改玩家資料、不推進 saveRev。
 * - 不註冊任何 debug.* 命令，也不 import SaveCommands／ApiSaveGateway／createLocalApi（它們會經 GameSession 拉進 cc）。
 *
 * Unity 對照：像每位玩家一個常駐的 ServerAuthority MonoBehaviour，自帶一顆 SQLite 存檔。
 */
import { DurableObject } from 'cloudflare:workers';
import type { Env } from '../env';
import { systemClock, cryptoRandom, type Clock, type RandomSource } from '../clock';
import { DEFAULT_RATE_LIMITS, PERSISTED_COOLDOWN_CLASSES, type RateClass, type RateLimitedDetail } from '../ratelimit/policies';
import { EMPTY_COOLDOWN, gate, onSuccess, type BucketState, type CooldownState } from '../ratelimit/cooldown';
import { latestSchemaVersion, readSchemaVersion, runDoMigrations, type MigrationReport } from './schema';
import { LocalApiAdapter } from '../../../assets/scripts/core/api/localserver/LocalApiAdapter';
import { registerWalletCommands } from '../../../assets/scripts/core/api/localserver/WalletCommands';
import { hashSnapshot } from '../../../assets/scripts/core/api/localserver/SaveHash';
import { API_ERRORS, buildFail, type ApiErrorDef } from '../../../assets/scripts/shared/api/ApiErrors';
import { API_PROTOCOL_VERSION, type ApiOk, type ApiRequest, type ApiResult } from '../../../assets/scripts/shared/api/ApiProtocol';
import { PAID_CURRENCIES, tierOf } from '../../../assets/scripts/shared/api/CommandTier';
import {
    findAuthorityField,
    type GrantOrder, type GrantResult, type ReclaimResult, type SaveFullResponse, type SavePullResponse,
} from '../../../assets/scripts/shared/api/ServerProtocol';
import { SqlWalletPort } from './ports/SqlWalletPort';
import { SqlSaveStore, type SnapshotRow } from './ports/SqlSaveStore';
import { DEFAULT_COMMAND_POLICY, judgeBatch, refillCredit, type CommandPolicy } from '../commands/BatchJudge';
import { COMMAND_BATCH_MAX, type CommandBatchResponse, type CommandRecord, type DialogueLookupResponse } from '../../../assets/scripts/shared/api/ServerProtocol';
import { DEFAULT_DIALOGUE_POLICY, dialogueLinesKvKey, httpNpcBrain, sanitizeLines, utcDay, verifyLookupKeys, type DialoguePolicy, type NpcBrainClient, type VerifiedKey } from '../dialogue/DialogueGateway';

/** Worker 轉進來的一個請求（已驗 JWT、已過第 2 層限流與綁定門檻） */
export interface AuthorityRequest {
    path: string;
    cls: RateClass;
    reqId: string;
    playerId: string;
    body: unknown;
}

export type AuthorityResponse =
    | { kind: 'rateLimited'; detail: RateLimitedDetail }
    | { kind: 'fail'; code: 'E104' | 'E105'; message: string }
    | { kind: 'ok'; result: unknown; saveRev: number }
    /** 完整的 ApiResult（成功或業務失敗），Worker 原樣以 HTTP 200 回給客戶端（SRV-06 第 2.1 節） */
    | { kind: 'api'; result: ApiResult };

/** M1 伺服器已實作的 A 級命令；其餘 A 級命令（正式轉蛋、保底、付費商城）由後續卡接上，先回 E104 */
export const SERVER_A_COMMANDS: readonly string[] = Object.freeze(['wallet.spend']);

/** M1 的 /query 只開放錢包餘額 */
export const SERVER_QUERIES: readonly string[] = Object.freeze(['wallet.balance']);

/** 冪等紀錄保留 7 天（SRV-07 第 2.5 節） */
export const IDEMPOTENCY_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export interface RebuildReport {
    /** 重建前後不同的幣別 */
    diff: Record<string, { before: number; after: number }>;
    /** 帳本缺、依 D1 補發的收據或訂單 */
    regranted: string[];
    /** 已退款卻沒扣回、這次補扣的收據或訂單 */
    reclaimed: string[];
}

const COOLDOWN_KEY = (cls: RateClass) => `cooldown:${cls}`;

export class PlayerAuthority extends DurableObject<Env> {
    private readonly cooldowns = new Map<RateClass, CooldownState>();
    private readonly buckets = new Map<RateClass, BucketState>();
    private readonly inFlight = new Map<RateClass, number>();
    private lastMigration: MigrationReport = { from: 0, to: 0, applied: [] };
    clock: Clock = systemClock;
    random: RandomSource = cryptoRandom;
    /** /commands 的裁決政策；上限數值待企劃（Q-SRV-21），enforce 預設 'log'（SRV-01 第 4.2 節） */
    commandPolicy: CommandPolicy = { ...DEFAULT_COMMAND_POLICY };
    /** 台詞每日配額與全域預算（Q-SRV-41 待定，暫定值；SRV-04 第 5 章） */
    dialoguePolicy: DialoguePolicy = { ...DEFAULT_DIALOGUE_POLICY };
    /** 沒有網址或權杖就是 undefined：只回快取，不生成 */
    npcBrain?: NpcBrainClient;
    private pendingDialogue: Promise<void>[] = [];
    private walletPort?: SqlWalletPort;
    private adapter?: LocalApiAdapter;

    constructor(ctx: DurableObjectState, env: Env) {
        super(ctx, env);
        this.npcBrain = httpNpcBrain(env.NPC_BRAIN_URL, env.NPC_BRAIN_TOKEN);
        ctx.blockConcurrencyWhile(async () => {
            this.lastMigration = runDoMigrations(this.ctx.storage.sql, fn => this.ctx.storage.transactionSync(fn));
        });
    }

    /** 測試與營運檢查用：目前 schema 版本與建構時跑了哪些遷移 */
    async schemaInfo(): Promise<{ schemaVer: number; latest: number; lastMigration: MigrationReport }> {
        return { schemaVer: readSchemaVersion(this.ctx.storage.sql), latest: latestSchemaVersion(), lastMigration: this.lastMigration };
    }

    async handle(req: AuthorityRequest): Promise<AuthorityResponse> {
        const now = this.clock.now();
        this.rememberPlayer(req.playerId, now);
        const policy = DEFAULT_RATE_LIMITS.classes[req.cls];
        const cooldown = await this.loadCooldown(req.cls);
        const decision = gate(req.cls, policy, cooldown, this.buckets.get(req.cls), this.inFlight.get(req.cls) ?? 0, now, this.random);
        if (decision.bucket) this.buckets.set(req.cls, decision.bucket);
        if (!decision.ok) {
            await this.saveCooldown(req.cls, decision.cooldown);
            return { kind: 'rateLimited', detail: decision.detail };
        }
        this.inFlight.set(req.cls, (this.inFlight.get(req.cls) ?? 0) + 1);
        try {
            const res = await this.dispatch(req);
            await this.saveCooldown(req.cls, onSuccess(decision.cooldown));
            return res;
        } finally {
            this.inFlight.set(req.cls, Math.max(0, (this.inFlight.get(req.cls) ?? 1) - 1));
        }
    }

    /** 端點處理；還沒接上的端點回維護中 */
    private async dispatch(req: AuthorityRequest): Promise<AuthorityResponse> {
        if (this.getMeta('maintenance') === '1') return { kind: 'fail', code: 'E104', message: '帳號資料維護中' };
        switch (req.path) {
            case '/api/v1/cmd': return { kind: 'api', result: await this.cmd(req) };
            case '/api/v1/query': return { kind: 'api', result: await this.query(req) };
            case '/api/v1/save/pull': return { kind: 'api', result: this.savePull(req) };
            case '/api/v1/save/full': return { kind: 'api', result: await this.saveFull(req) };
            case '/api/v1/commands': return { kind: 'api', result: await this.commands(req) as unknown as ApiResult };
            case '/api/v1/dialogue/lookup':
            case '/api/v1/dialogue/report': return { kind: 'api', result: await this.dialogueLookup(req) };
            default: return { kind: 'fail', code: 'E104', message: `${req.path} 尚未開放` };
        }
    }

    // ── 命令（A 級） ──

    private async cmd(req: AuthorityRequest): Promise<ApiResult> {
        const now = this.clock.now();
        const body = asRecord(req.body);
        const fail = (def: ApiErrorDef, message: string) => this.failResult(req.reqId, def, message, now);
        const cmd = typeof body.cmd === 'string' ? body.cmd : '';
        const idemKey = typeof body.idemKey === 'string' && body.idemKey.length > 0 ? body.idemKey : undefined;
        const args = body.args;
        if (!idemKey) return fail(API_ERRORS.INVALID_SCHEMA, '會改狀態的命令必須帶 idemKey');
        if (!args || typeof args !== 'object' || Array.isArray(args)) return fail(API_ERRORS.INVALID_SCHEMA, 'args 必須是物件');
        const a = args as Record<string, unknown>;
        if (tierOf(cmd, a) !== 'A') return fail(API_ERRORS.COMMAND_UNKNOWN, `${cmd} 不是 A 級命令；B、C 級命令在本機執行`);
        // 付費貨幣只能由訂單或收據入帳（grant），客戶端不能自己加
        if (cmd === 'wallet.earn') return fail(API_ERRORS.FORBIDDEN_FIELD, '付費貨幣只能由購買入帳');

        const hit = this.idemHit(idemKey, now);
        if (hit) return { ...hit, reqId: req.reqId, replayed: true, errorCode: 'E101' } as ApiResult;

        if (!SERVER_A_COMMANDS.includes(cmd)) return fail(API_ERRORS.MAINTENANCE, `${cmd} 尚未開放`);
        const wallet = this.wallet();
        if (PAID_CURRENCIES.some(c => wallet.balance(c) < 0)) return fail(API_ERRORS.PAYMENT_LOCKED, '付費貨幣為負，付費功能鎖定中');

        wallet.ref = { reason: `${cmd}:${typeof a.reason === 'string' ? a.reason : ''}`, refKind: 'cmd', refId: idemKey };
        const request: ApiRequest = {
            v: typeof body.v === 'number' ? body.v : API_PROTOCOL_VERSION,
            reqId: req.reqId,
            idemKey,
            cmd,
            clientTime: typeof body.clientTime === 'number' ? body.clientTime : now,
            args: a,
        };
        const res = await this.api().handle(request);
        const saveRev = this.metaInt('save_rev');
        if (!res.ok) return { ...res, saveRev, serverTime: now };
        const aRev = this.bumpMeta('a_rev');
        const out: ApiOk = { ...res, saveRev, aRev, serverTime: now };
        this.ctx.storage.sql.exec(
            'INSERT INTO idempotency (idem_key, response_json, created_at) VALUES (?, ?, ?)',
            idemKey, JSON.stringify(out), now,
        );
        return out;
    }

    // ── 命令批次（B 級，PROG-2-11669） ──

    private async commands(req: AuthorityRequest): Promise<CommandBatchResponse | ApiResult> {
        const now = this.clock.now();
        const body = asRecord(req.body);
        const sql = this.ctx.storage.sql;
        const saveRev = this.metaInt('save_rev');
        const fail = (def: ApiErrorDef, message: string) => this.failResult(req.reqId, def, message, now);
        const commands = body.commands;
        if (!Array.isArray(commands) || !Number.isInteger(body.baseRev)) return fail(API_ERRORS.INVALID_SCHEMA, '需要 baseRev 與 commands 陣列');
        if (commands.length > COMMAND_BATCH_MAX) return fail(API_ERRORS.INVALID_SCHEMA, `每批最多 ${COMMAND_BATCH_MAX} 筆`);
        if (body.baseRev !== saveRev) return fail(API_ERRORS.REV_CONFLICT, '存檔版本已變，請先拉最新存檔再重送');

        const policy = this.commandPolicy;
        const lastAtRaw = this.getMeta('rate_credit_at');
        const lastAt = lastAtRaw === undefined ? undefined : Number(lastAtRaw);
        const credit = refillCredit(parseCredit(this.getMeta('rate_credit')), lastAt, now, policy);
        const ackedSeq = this.metaInt('cmd_acked_seq');
        const judged = judgeBatch({ commands: commands as CommandRecord[], ackedSeq, credit, policy, serverNow: now });
        if (judged.errorCode === API_ERRORS.INVALID_SCHEMA.code) return fail(API_ERRORS.INVALID_SCHEMA, '命令格式錯誤或序號不連續');

        const hour = Math.floor(now / 3_600_000) * 3_600_000;
        this.ctx.storage.transactionSync(() => {
            for (const row of judged.rows) {
                const r = row.record;
                sql.exec(
                    'INSERT INTO command_log (seq, name, args_json, idem_key, seed_ref_json, config_ver, rule_ver, content_json, client_time, server_time, status, reason, result_hash) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING',
                    r.seq, r.name, JSON.stringify(r.args ?? null), r.idemKey, r.seedRef ? JSON.stringify(r.seedRef) : null, r.configVer, r.ruleVer,
                    r.contentVer ? JSON.stringify(r.contentVer) : null, r.clientTime, now, row.status, row.reason ?? null, r.localResultHash ?? null,
                );
            }
            for (const [metric, amount] of Object.entries(judged.accepted)) {
                if (amount <= 0) continue;
                sql.exec('INSERT INTO rate_window (metric, window_start, amount) VALUES (?, ?, ?) ON CONFLICT(metric, window_start) DO UPDATE SET amount = amount + excluded.amount', metric, hour, amount);
            }
            this.setMeta('cmd_acked_seq', String(judged.ackSeq));
            this.setMeta('rate_credit', JSON.stringify(judged.credit));
            this.setMeta('rate_credit_at', String(now));
        });
        for (const a of judged.anomalies) {
            await this.env.DB.prepare('INSERT INTO anomaly_log (player_id, code, detail_json, created_at) VALUES (?, ?, ?, ?)')
                .bind(req.playerId, a.code, JSON.stringify(a.detail), now).run();
        }
        return {
            v: API_PROTOCOL_VERSION,
            reqId: req.reqId,
            ok: true,
            saveRev,
            ackSeq: judged.ackSeq,
            delta: [],
            adjusted: judged.adjusted,
            serverTime: now,
            ...(judged.errorCode ? { errorCode: judged.errorCode } : {}),
        };
    }

    private async query(req: AuthorityRequest): Promise<ApiResult> {
        const now = this.clock.now();
        const body = asRecord(req.body);
        const cmd = typeof body.cmd === 'string' ? body.cmd : '';
        if (!SERVER_QUERIES.includes(cmd)) return this.failResult(req.reqId, API_ERRORS.COMMAND_UNKNOWN, `${cmd} 不在伺服器查詢清單`, now);
        const res = await this.api().handle({
            v: typeof body.v === 'number' ? body.v : API_PROTOCOL_VERSION,
            reqId: req.reqId,
            cmd,
            clientTime: now,
            args: body.args && typeof body.args === 'object' ? body.args : {},
        });
        return { ...res, saveRev: this.metaInt('save_rev'), ...(res.ok ? { aRev: this.metaInt('a_rev') } : {}), serverTime: now } as ApiResult;
    }

    // ── 存檔 ──

    private savePull(req: AuthorityRequest): ApiResult<SavePullResponse> {
        const now = this.clock.now();
        const row = new SqlSaveStore(this.ctx.storage.sql).latest();
        const saveRev = this.metaInt('save_rev');
        const aRev = this.metaInt('a_rev');
        const wallet = this.wallet().snapshot();
        const authorityWallet: Record<string, number> = {};
        for (const c of PAID_CURRENCIES) authorityWallet[c] = wallet[c] ?? 0;
        return this.okResult(req.reqId, {
            snapshot: row ? JSON.parse(row.body) : null,
            anchorHash: row ? row.body_hash : null,
            saveRev,
            aRev,
            authority: { wallet: authorityWallet },
        }, now, saveRev, aRev);
    }

    private async saveFull(req: AuthorityRequest): Promise<ApiResult> {
        const now = this.clock.now();
        const body = asRecord(req.body);
        const fail = (def: ApiErrorDef, message: string) => this.failResult(req.reqId, def, message, now);
        const idemKey = typeof body.idemKey === 'string' && body.idemKey.length > 0 ? body.idemKey : undefined;
        if (!idemKey) return fail(API_ERRORS.INVALID_SCHEMA, 'save.full 必須帶 idemKey');
        const hit = this.idemHit(idemKey, now);
        if (hit) return { ...hit, reqId: req.reqId, replayed: true, errorCode: 'E101' } as ApiResult;
        const snapshot = asRecord(body.args).snapshot;
        if (!snapshot || typeof snapshot !== 'object' || Array.isArray(snapshot)) return fail(API_ERRORS.INVALID_SCHEMA, 'snapshot 必須是物件');
        const forbidden = findAuthorityField(snapshot);
        if (forbidden) return fail(API_ERRORS.FORBIDDEN_FIELD, `快照不得帶 A 級欄位 ${forbidden}`);

        const hash = hashSnapshot(snapshot);
        const text = JSON.stringify(snapshot);
        const rev = this.metaInt('save_rev') + 1;
        const archived = new SqlSaveStore(this.ctx.storage.sql).insert(rev, text, hash, now);
        this.setMeta('save_rev', String(rev));
        const out = this.okResult<SaveFullResponse>(req.reqId, { hash, saveRev: rev }, now, rev, this.metaInt('a_rev'));
        this.ctx.storage.sql.exec(
            'INSERT INTO idempotency (idem_key, response_json, created_at) VALUES (?, ?, ?)',
            idemKey, JSON.stringify(out), now,
        );
        if (archived.length > 0) await this.archiveSnapshots(archived);
        return out;
    }

    /** 超過 5 份的舊快照壓縮後搬到 R2（SRV-07 第 5 章） */
    private async archiveSnapshots(rows: SnapshotRow[]): Promise<void> {
        const playerId = this.getMeta('player_id') ?? this.ctx.id.name ?? 'unknown';
        for (const row of rows) {
            const gz = await new Response(new Blob([row.body]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer();
            await this.env.CONTENT.put(`backup/save/${playerId}/${row.rev}.json.gz`, gz, {
                httpMetadata: { contentType: 'application/json', contentEncoding: 'gzip' },
                customMetadata: { hash: row.body_hash },
            });
        }
    }

    // ── 內部 RPC（不對外；SRV-06 第 6 章） ──

    /**
     * 發貨：同一個 refKind＋refId 只入帳一次（帳本唯一索引＋grant_log）。
     * 由金流回呼、收據驗證、Cron 補發呼叫（SRV-02 第 6.1 節），也是測試準備餘額的入口。
     */
    async grant(order: GrantOrder): Promise<GrantResult> {
        const now = this.clock.now();
        const wallet = this.wallet();
        if (!order || !order.refId || !order.productId || (order.refKind !== 'order' && order.refKind !== 'receipt')) {
            throw new Error('grant 參數不完整');
        }
        const entries = Object.entries(order.grant ?? {}).filter(([, n]) => Number.isInteger(n) && n > 0);
        if (entries.length === 0) throw new Error('grant 沒有可入帳的數量');
        if (wallet.hasRef(order.refKind, order.refId)) {
            return { granted: false, aRev: this.metaInt('a_rev'), balance: wallet.snapshot() };
        }
        return this.ctx.storage.transactionSync(() => {
            for (const [currency, n] of entries) {
                wallet.apply(currency, n, { reason: `grant:${order.productId}`, refKind: order.refKind, refId: order.refId });
            }
            this.ctx.storage.sql.exec(
                'INSERT INTO grant_log (ref_id, source, product_id, granted_json, granted_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(ref_id) DO NOTHING',
                order.refId, order.source, order.productId, JSON.stringify(Object.fromEntries(entries)), now,
            );
            const aRev = this.bumpMeta('a_rev');
            return { granted: true, aRev, balance: wallet.snapshot() };
        });
    }

    /**
     * 扣回（退款、Voided Purchases；SRV-02 第 6.1 節第 6 步）：沒入帳過或已扣回就不動。
     * 扣到負數照扣，付費貨幣為負時 /cmd 回 E726 鎖付費功能，直到補足（SRV-02 第 6 章共通規則）。
     */
    async reclaim(order: GrantOrder): Promise<ReclaimResult> {
        const now = this.clock.now();
        const wallet = this.wallet();
        if (!order || !order.refId || (order.refKind !== 'order' && order.refKind !== 'receipt')) throw new Error('reclaim 參數不完整');
        const entries = Object.entries(order.grant ?? {}).filter(([, n]) => Number.isInteger(n) && n > 0);
        const locked = () => PAID_CURRENCIES.some(c => wallet.balance(c) < 0);
        if (!wallet.hasRef(order.refKind, order.refId) || wallet.hasRef('refund', order.refId) || entries.length === 0) {
            return { reclaimed: false, aRev: this.metaInt('a_rev'), balance: wallet.snapshot(), locked: locked() };
        }
        return this.ctx.storage.transactionSync(() => {
            for (const [currency, n] of entries) {
                wallet.apply(currency, -n, { reason: `reclaim:${order.productId}`, refKind: 'refund', refId: order.refId });
            }
            this.ctx.storage.sql.exec('UPDATE grant_log SET revoked_at = ? WHERE ref_id = ?', now, order.refId);
            const aRev = this.bumpMeta('a_rev');
            return { reclaimed: true, aRev, balance: wallet.snapshot(), locked: locked() };
        });
    }

    /**
     * 餘額重建（SRV-11 第 2.1 節，admin.rebuildWallet 的 DO 端）：
     * 唯讀 → 依 D1 purchase_ledger 補發缺的 granted、補扣沒扣回的 refunded → 餘額改成帳本加總 → 有差額寫 anomaly_log → 解除唯讀。
     * 對外的管理端點與 Cloudflare Access 保護由 SRV-11 的卡接上。
     */
    async rebuildWallet(): Promise<RebuildReport> {
        const now = this.clock.now();
        // DO 名稱就是 playerId（idFromName）；還沒收過請求時 meta 裡沒有，改用 DO 名稱
        const playerId = this.getMeta('player_id') ?? this.ctx.id.name;
        if (!playerId) throw new Error('這個 DO 還沒有玩家');
        const wallet = this.wallet();
        this.setMeta('maintenance', '1');
        try {
            const rows = (await this.env.DB.prepare(
                "SELECT l.provider, l.receipt_id, l.state, p.grant_json FROM purchase_ledger l LEFT JOIN products p ON p.product_id = l.product_id WHERE l.player_id = ? AND l.state IN ('granted','refunded')",
            ).bind(playerId).all<{ provider: string; receipt_id: string; state: string; grant_json: string | null }>()).results;
            const regranted: string[] = [];
            const reclaimed: string[] = [];
            for (const row of rows) {
                const refKind = row.provider === 'ecpay' ? 'order' : 'receipt';
                const grant = parseGrant(row.grant_json);
                if (!wallet.hasRef(refKind, row.receipt_id)) {
                    for (const [currency, n] of grant) wallet.apply(currency, n, { reason: 'wallet_rebuilt', refKind, refId: row.receipt_id });
                    regranted.push(row.receipt_id);
                }
                if (row.state === 'refunded' && !wallet.hasRef('refund', row.receipt_id)) {
                    for (const [currency, n] of grant) wallet.apply(currency, -n, { reason: 'wallet_rebuilt', refKind: 'refund', refId: row.receipt_id });
                    reclaimed.push(row.receipt_id);
                }
            }
            const diff = wallet.resetToLedger();
            if (Object.keys(diff).length > 0 || regranted.length > 0 || reclaimed.length > 0) {
                await this.env.DB.prepare('INSERT INTO anomaly_log (player_id, code, detail_json, created_at) VALUES (?, ?, ?, ?)')
                    .bind(playerId, 'wallet_rebuilt', JSON.stringify({ diff, regranted, reclaimed }), now).run();
            }
            if (regranted.length > 0 || reclaimed.length > 0) this.bumpMeta('a_rev');
            return { diff, regranted, reclaimed };
        } finally {
            this.setMeta('maintenance', '0');
        }
    }

    /** 測試與營運檢查用：餘額、帳本、版本號 */
    async walletInfo(): Promise<{ balance: Record<string, number>; ledgerTotals: Record<string, number>; ledgerCount: number; aRev: number; saveRev: number }> {
        const wallet = this.wallet();
        return {
            balance: wallet.snapshot(),
            ledgerTotals: wallet.ledgerTotals(),
            ledgerCount: wallet.ledger().length,
            aRev: this.metaInt('a_rev'),
            saveRev: this.metaInt('save_rev'),
        };
    }

    // ── 小工具 ──

    private wallet(): SqlWalletPort {
        if (!this.walletPort) {
            this.walletPort = new SqlWalletPort(this.ctx.storage.sql, fn => this.ctx.storage.transactionSync(fn), () => this.clock.now());
        }
        return this.walletPort;
    }

    /** 伺服器端的命令處理器：沿用客戶端同一份 WalletCommands，只把錢包換成 SQL 版 */
    private api(): LocalApiAdapter {
        if (!this.adapter) {
            this.adapter = new LocalApiAdapter({ now: () => this.clock.now() });
            const wallet = this.wallet();
            registerWalletCommands(this.adapter, () => wallet);
        }
        return this.adapter;
    }

    private idemHit(idemKey: string, now: number): ApiResult | undefined {
        this.ctx.storage.sql.exec('DELETE FROM idempotency WHERE created_at < ?', now - IDEMPOTENCY_TTL_MS);
        const row = this.ctx.storage.sql.exec<{ response_json: string }>('SELECT response_json FROM idempotency WHERE idem_key = ?', idemKey).toArray()[0];
        return row ? JSON.parse(row.response_json) as ApiResult : undefined;
    }

    private okResult<T>(reqId: string, result: T, now: number, saveRev: number, aRev: number): ApiOk<T> {
        return { v: API_PROTOCOL_VERSION, reqId, ok: true, saveRev, aRev, serverTime: now, result };
    }

    // ── 台詞閘道（PROG-2-11674，SRV-04 第 5 章） ──

    /** 測試用：等背景生成全部跑完 */
    async settleDialogueGeneration(): Promise<void> {
        const pending = this.pendingDialogue;
        this.pendingDialogue = [];
        await Promise.all(pending);
    }

    private async dialogueLookup(req: AuthorityRequest): Promise<ApiResult> {
        const now = this.clock.now();
        const body = asRecord(req.body);
        const verified = verifyLookupKeys(body.keys);
        if (!verified.ok) {
            const def = verified.code === API_ERRORS.DIALOGUE_KEY_INVALID.code ? API_ERRORS.DIALOGUE_KEY_INVALID : API_ERRORS.INVALID_SCHEMA;
            return this.failResult(req.reqId, def, verified.message, now);
        }
        const policy = this.dialoguePolicy;
        const day = utcDay(now);
        const db = this.env.DB;
        const keys = Array.from(new Map(verified.keys.map(k => [k.keyHash, k])).values());

        // 1. 全球庫：D1 索引決定能不能給這位玩家，句子在 KV
        type IndexRow = { key_hash: string; status: string; owner_player: string | null };
        const rows = keys.length === 0 ? [] : (await db.prepare(`SELECT key_hash, status, owner_player FROM dialogue_index WHERE key_hash IN (${keys.map(() => '?').join(',')})`)
            .bind(...keys.map(k => k.keyHash)).all<IndexRow>()).results;
        const index = new Map(rows.map(r => [r.key_hash, r]));
        const hits: DialogueLookupResponse['hits'] = [];
        const misses: string[] = [];
        const candidates: VerifiedKey[] = [];
        for (const k of keys) {
            const row = index.get(k.keyHash);
            const visible = row && (row.status === 'public' || ((row.status === 'private' || row.status === 'review') && row.owner_player === req.playerId));
            if (visible) {
                const cached = await this.env.HOT.get<{ lines: string[]; ver: string }>(dialogueLinesKvKey(k.keyHash), { type: 'json', cacheTtl: 300 });
                if (cached && Array.isArray(cached.lines) && cached.lines.length > 0) {
                    hits.push({ keyHash: k.keyHash, lines: cached.lines, ver: String(cached.ver ?? '') });
                    continue;
                }
            }
            misses.push(k.keyHash);
            if (!row) candidates.push(k);
        }

        // 2. 玩家每日配額（DO 內）與全域每日預算（D1 條件式扣減）
        const sql = this.ctx.storage.sql;
        const used = Number(sql.exec<{ used: number }>('SELECT used FROM dialogue_quota WHERE day = ?', day).toArray()[0]?.used ?? 0);
        let quotaLeft = Math.max(0, policy.playerDaily - used);
        let quotaBlocked = false;
        let budgetBlocked = false;
        await db.prepare('INSERT INTO dialogue_stats (day, lookups, hits, misses) VALUES (?, 1, ?, ?) ON CONFLICT(day) DO UPDATE SET lookups = lookups + 1, hits = hits + excluded.hits, misses = misses + excluded.misses')
            .bind(day, hits.length, misses.length).run();
        if (this.npcBrain) {
            for (const k of candidates) {
                if (quotaLeft <= 0) { quotaBlocked = true; break; }
                const budget = await db.prepare('UPDATE dialogue_stats SET generated = generated + 1 WHERE day = ? AND generated < ?').bind(day, policy.globalDaily).run();
                if ((budget.meta.changes ?? 0) === 0) { budgetBlocked = true; break; }
                // 同一個鍵只登記一次「生成中」；搶輸的人不呼叫 NPC Brain（SRV-10 第 6 章第 2 點）
                const claim = await db.prepare("INSERT INTO dialogue_index (key_hash, key_json, status, line_count, owner_player, created_at, updated_at) VALUES (?, ?, 'generating', 0, ?, ?, ?) ON CONFLICT(key_hash) DO NOTHING")
                    .bind(k.keyHash, JSON.stringify(k.parts), req.playerId, now, now).run();
                if ((claim.meta.changes ?? 0) === 0) {
                    await db.prepare('UPDATE dialogue_stats SET generated = generated - 1 WHERE day = ?').bind(day).run();
                    continue;
                }
                quotaLeft -= 1;
                sql.exec('INSERT INTO dialogue_quota (day, used) VALUES (?, 1) ON CONFLICT(day) DO UPDATE SET used = used + 1', day);
                const job = this.generateDialogue(k, req.playerId);
                this.pendingDialogue.push(job);
                this.ctx.waitUntil(job);
            }
        }

        const errorCode = budgetBlocked ? API_ERRORS.DIALOGUE_BUDGET_EXCEEDED.code
            : quotaBlocked ? API_ERRORS.DIALOGUE_QUOTA_EXCEEDED.code
            : misses.length > 0 ? API_ERRORS.DIALOGUE_CACHE_MISS.code : undefined;
        const result: DialogueLookupResponse = { hits, misses, quotaLeft };
        const res: ApiOk<DialogueLookupResponse> = {
            v: API_PROTOCOL_VERSION, reqId: req.reqId, ok: true, saveRev: this.metaInt('save_rev'), serverTime: now, result,
            ...(errorCode ? { errorCode: errorCode as NonNullable<ApiOk['errorCode']> } : {}),
        };
        return res;
    }

    /** 背景生成：成功存 KV 句子並把索引改為 private（只給生成者）；失敗撤掉「生成中」，之後可再試 */
    private async generateDialogue(k: VerifiedKey, playerId: string): Promise<void> {
        const db = this.env.DB;
        try {
            const lines = sanitizeLines(await this.npcBrain!.generate(k.keyHash, k.parts), this.dialoguePolicy);
            if (lines.length === 0) throw new Error('empty');
            const now = this.clock.now();
            await this.env.HOT.put(dialogueLinesKvKey(k.keyHash), JSON.stringify({ lines, ver: String(now) }));
            await db.prepare("UPDATE dialogue_index SET status = 'private', line_count = ?, owner_player = ?, updated_at = ? WHERE key_hash = ? AND status = 'generating'")
                .bind(lines.length, playerId, now, k.keyHash).run();
        } catch {
            await db.prepare("DELETE FROM dialogue_index WHERE key_hash = ? AND status = 'generating'").bind(k.keyHash).run();
        }
    }

    private failResult(reqId: string, def: ApiErrorDef, message: string, now: number): ApiResult {
        return buildFail(reqId, def, message, now, this.metaInt('save_rev'));
    }

    private getMeta(key: string): string | undefined {
        const row = this.ctx.storage.sql.exec<{ value: string }>('SELECT value FROM meta WHERE key = ?', key).toArray()[0];
        return row ? String(row.value) : undefined;
    }

    private setMeta(key: string, value: string): void {
        this.ctx.storage.sql.exec('INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', key, value);
    }

    private metaInt(key: string): number {
        const n = Number(this.getMeta(key) ?? 0);
        return Number.isFinite(n) ? n : 0;
    }

    private bumpMeta(key: string): number {
        const next = this.metaInt(key) + 1;
        this.setMeta(key, String(next));
        return next;
    }

    private rememberPlayer(playerId: string, now: number): void {
        const sql = this.ctx.storage.sql;
        sql.exec("INSERT INTO meta (key, value) VALUES ('player_id', ?) ON CONFLICT(key) DO NOTHING", playerId);
        sql.exec("INSERT INTO meta (key, value) VALUES ('created_at', ?) ON CONFLICT(key) DO NOTHING", String(now));
    }

    private async loadCooldown(cls: RateClass): Promise<CooldownState> {
        const mem = this.cooldowns.get(cls);
        if (mem) return mem;
        if (PERSISTED_COOLDOWN_CLASSES.includes(cls)) {
            const stored = await this.ctx.storage.get<CooldownState>(COOLDOWN_KEY(cls));
            if (stored) {
                this.cooldowns.set(cls, stored);
                return stored;
            }
        }
        return EMPTY_COOLDOWN;
    }

    private async saveCooldown(cls: RateClass, state: CooldownState): Promise<void> {
        const prev = this.cooldowns.get(cls) ?? EMPTY_COOLDOWN;
        this.cooldowns.set(cls, state);
        if (!PERSISTED_COOLDOWN_CLASSES.includes(cls)) return;
        if (prev.notBefore === state.notBefore && prev.level === state.level && prev.lastStrikeAt === state.lastStrikeAt) return;
        await this.ctx.storage.put(COOLDOWN_KEY(cls), state);
    }
}

function asRecord(value: unknown): Record<string, unknown> {
    return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function parseCredit(raw: string | undefined): Record<string, number> {
    if (!raw) return {};
    try {
        const obj = JSON.parse(raw) as Record<string, unknown>;
        return Object.fromEntries(Object.entries(obj).filter((e): e is [string, number] => typeof e[1] === 'number' && Number.isFinite(e[1])));
    } catch {
        return {};
    }
}

function parseGrant(raw: string | null): Array<[string, number]> {
    if (!raw) return [];
    try {
        const obj = JSON.parse(raw) as Record<string, unknown>;
        return Object.entries(obj).filter((e): e is [string, number] => typeof e[1] === 'number' && Number.isInteger(e[1]) && e[1] > 0);
    } catch {
        return [];
    }
}
