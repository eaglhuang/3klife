/**
 * PlayerAuthority：每位玩家一個 Durable Object（SQLite），名稱＝playerId（doc_spec_1617 SRV-09 第 2 章）。
 *
 * - 建構時跑 DO 遷移（schema.ts，meta.schema_ver，可重入）。PROG-2-11665
 * - 第 3 層限流：冷卻鎖 → 令牌桶 → 同時進行中上限（SRV-10 第 4.2 節）；pay、llm 的冷卻寫進 DO 儲存。
 * - PROG-2-11668：`/cmd` 收 A 級命令（M1 只有 gems 的 wallet.spend）、`/query` 的 wallet.balance、
 *   `/save/pull`、`/save/full`；錢包只經 SqlWalletPort 改（每筆有帳本）；冪等存 SQL `idempotency` 表；
 *   A 級命令推進 `aRev`、不推進 `saveRev`（SRV-01 第 5.1 節）。內部 RPC：`grant`（發貨）、`rebuildWallet`（SRV-11 第 2.1 節）。
 * - PROG-2-11669：`/commands` 收 B 級命令批次（M2：記錄＋每小時上限，見 commands/BatchJudge.ts）；不改玩家資料、不推進 saveRev。
 *   M3：抽樣重演並比對 localResultHash（commands/ReplayRunner.ts）；不一致寫 E700 並全量重演 24 小時；超過 CPU 預算的交給 alarm。
 * - PROG-2-11676：`/rank/begin` 發一次性種子戰票、`/rank/submit` 合理上限→重演比對→寫 D1 leaderboard（只有這裡寫榜）；
 *   前段名次與抽樣先進審核區，DO alarm 二次重演後公開（SRV-03 第 3.2 節）。
 * - 不註冊任何 debug.* 命令，也不 import SaveCommands／ApiSaveGateway／createLocalApi（它們會經 GameSession 拉進 cc）。
 *
 * Unity 對照：像每位玩家一個常駐的 ServerAuthority MonoBehaviour，自帶一顆 SQLite 存檔。
 */
import { DurableObject } from 'cloudflare:workers';
import { spouseAgeRejectCode, type SpouseFacts } from '../../../assets/scripts/shared/AdultAge';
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
import { KEEP_WHEN_ABSENT, SqlBStateStore } from './BStateStore';
import { B_REPLAYERS, runBReplays, type BReplayer } from '../commands/BReplayRunner';
import { decideConfigVer, loadConfigVersions } from '../commands/ConfigVersions';
import { COMMAND_ARCHIVE_BATCH, DEFAULT_RETENTION, commandArchiveCutoff, commandArchiveKey, type RetentionPolicy } from '../retention/Retention';
import { DEFAULT_COMMAND_POLICY, judgeBatch, refillCredit, type BatchAdjustment, type BatchAnomaly, type CommandPolicy } from '../commands/BatchJudge';
import { DEFAULT_REPLAY_POLICY, runReplays, selectForReplay, type ReplayContext, type ReplayItem, type ReplayPolicy, type ReplayVerdict } from '../commands/ReplayRunner';
import { loadServerConfig } from '../config/ServerConfig';
import { planLegacyPityImport, planServerRedeem, planServerRoll } from '../commands/ServerGacha';
import { pruneRivalTradeCounts } from '../commands/RivalTradeReplay';
import { planRivalRefresh } from '../commands/RivalRefresh';
import { normalizePaidFeatureQuota } from '../../../assets/scripts/core/systems/PaidFeatureQuota';
import { rewardTierContext, type ServerConfigBundle } from '../../../assets/scripts/shared/api/ServerConfigBundle';
import { COMMAND_BATCH_MAX, DEFAULT_SEED_BATCH_COUNT, SEED_BATCH_MAX, type CommandBatchResponse, type SeedBatchResponse, type CommandRecord, type DialogueLookupResponse } from '../../../assets/scripts/shared/api/ServerProtocol';
import { RULE_VER } from '../../../assets/scripts/shared/api/RuleVersion';
import { deriveLocalSeed } from '../../../assets/scripts/shared/api/LocalSeed';
import { sha256Hex, validateBattleInputLog, type BattleInputLog } from '../../../assets/scripts/shared/battle/BattleInputLog';
import { RANK_TICKET_TTL_MS, maxPlausibleKillScore, rankRosterHash, replayRankBattle, validateRankRoster, type RankRoster } from '../../../assets/scripts/core/systems/RankReplay';
import type { RankBeginResponse, RankSubmitResponse } from '../../../assets/scripts/shared/api/ServerProtocol';
import { isRankBoard, readRankSeason } from '../rank/RankBoard';
import { EXPORT_COOLDOWN_MS, EXPORT_LINK_TTL_MS, EXPORT_VERSION, collectD1Export, exportDownloadPath, exportFileKey, exportKvKey, newExportToken } from '../auth/AccountExport';
import { DO_BACKUP_VERSION, doBackupKey, nextUtcMidnight, utcDayOf } from '../retention/DoBackup';
import { bondPairLookupFromSnapshot } from '../../../assets/scripts/core/systems/BondMoraleBonus';
import { DEFAULT_DIALOGUE_POLICY, dialogueLinesKvKey, httpNpcBrain, sanitizeLines, utcDay, verifyLookupKeys, type DialoguePolicy, type NpcBrainClient, type VerifiedKey } from '../dialogue/DialogueGateway';
import { applyRestorePlan, type RestorePlan, type RestoreReport } from '../ops/RestoreFromBackup';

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
/** 伺服器執行的獎勵命令：gems 池抽卡（PROG-2-12527）、天命兌換（PROG-2-12541）、舊保底匯入（PROG-2-12542） */
export const SERVER_REWARD_COMMANDS: readonly string[] = Object.freeze(['reward.roll', 'reward.pity.redeem', 'reward.importLegacyPity']);

/** M1 的 /query 只開放錢包餘額 */
export const SERVER_QUERIES: readonly string[] = Object.freeze(['wallet.balance']);

/** 排行審核區：前 N 名必二次重演、其餘依百分比抽樣（SRV-03 第 3.2 節「分兩步上線」第一步） */
export interface RankPolicy {
    reviewTop: number;
    samplePercent: number;
}
export const DEFAULT_RANK_POLICY: RankPolicy = Object.freeze({ reviewTop: 100, samplePercent: 5 });

/** 一份輸入紀錄最多幾步（防灌爆重演成本） */
export const RANK_LOG_STEPS_MAX = 5000;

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
    /** /commands 的重演政策（SRV-01 第 4.1 節） */
    replayPolicy: ReplayPolicy = { ...DEFAULT_REPLAY_POLICY };
    /** 存檔缺席時保留伺服器那份的分片（PROG-2-12712；測試可換） */
    keepWhenAbsent: readonly string[] = KEEP_WHEN_ABSENT;
    /** 台詞每日配額與全域預算（Q-SRV-41 待定，暫定值；SRV-04 第 5 章） */
    dialoguePolicy: DialoguePolicy = { ...DEFAULT_DIALOGUE_POLICY };
    /** 排行審核區政策 */
    rankPolicy: RankPolicy = { ...DEFAULT_RANK_POLICY };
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
            await this.noteBackupChange();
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
            case '/api/v1/rank/begin': return { kind: 'api', result: await this.rankBegin(req) };
            case '/api/v1/rank/submit': return { kind: 'api', result: await this.rankSubmit(req) };
            case '/api/v1/rng/seeds': return { kind: 'api', result: this.rngSeeds(req) };
            case '/api/v1/account/export': return this.accountExport(req);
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

        if (!SERVER_A_COMMANDS.includes(cmd) && !SERVER_REWARD_COMMANDS.includes(cmd) && cmd !== 'rival.refreshTrade') return fail(API_ERRORS.MAINTENANCE, `${cmd} 尚未開放`);
        const wallet = this.wallet();
        if (PAID_CURRENCIES.some(c => wallet.balance(c) < 0)) return fail(API_ERRORS.PAYMENT_LOCKED, '付費貨幣為負，付費功能鎖定中');
        const configVer = typeof body.configVer === 'string' ? body.configVer : '';
        if (cmd === 'reward.roll') return this.serverRoll(req.reqId, a, idemKey, configVer, now);
        if (cmd === 'reward.pity.redeem') return this.serverRedeem(req.reqId, a, idemKey, configVer, now);
        if (cmd === 'reward.importLegacyPity') return this.importLegacyPity(req.reqId, a, idemKey, configVer, now);
        if (cmd === 'rival.refreshTrade') return this.rivalRefresh(req.reqId, a, idemKey, now);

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

    /**
     * 伺服器抽 gems 池（PROG-2-12527）：照配表包價格扣 gems、伺服器種子與保底抽、寫 server_grant。
     * 先算好抽取結果（純函式）再扣款，扣款成功才寫保底與紀錄，避免扣了錢沒結果。
     */
    private async serverRoll(reqId: string, args: Record<string, unknown>, idemKey: string, configVer: string, now: number): Promise<ApiResult> {
        const sql = this.ctx.storage.sql;
        const fail = (def: ApiErrorDef, message: string) => this.failResult(reqId, def, message, now);
        const pity: Record<string, number> = {};
        for (const row of sql.exec<{ counter_key: string; value: number }>('SELECT counter_key, value FROM reward_pity').toArray()) pity[row.counter_key] = Number(row.value);
        const seedHex = randomHex(32);
        const decision = planServerRoll(args, await loadServerConfig(this.env, configVer), pity, seedHex, now);
        if (!decision.ok) return fail(decision.err, decision.message);
        const plan = decision.plan;
        if (sql.exec('SELECT 1 FROM server_grant WHERE grant_key = ?', plan.grantKey).toArray().length > 0) {
            return fail(API_ERRORS.INVALID_SCHEMA, 'grantKey 已經用過');
        }
        const wallet = this.wallet();
        wallet.ref = { reason: `reward.roll:${plan.poolId}`, refKind: 'cmd', refId: idemKey };
        if (!wallet.spend('gems', plan.cost)) return fail(API_ERRORS.INSUFFICIENT_BALANCE, `gems 不足，需要 ${plan.cost}`);
        for (const [key, value] of Object.entries(plan.pityAfter)) {
            sql.exec('INSERT INTO reward_pity (counter_key, value) VALUES (?, ?) ON CONFLICT(counter_key) DO UPDATE SET value = excluded.value', key, value);
        }
        sql.exec(
            'INSERT INTO server_grant (grant_key, pool_id, count, cost_gems, seed_hex, config_ver, items_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
            plan.grantKey, plan.poolId, plan.count, plan.cost, seedHex, configVer, JSON.stringify(plan.items), now,
        );
        const balance = wallet.balance('gems');
        const result = {
            grantKey: plan.grantKey, poolId: plan.poolId, count: plan.count, spent: { gems: plan.cost }, items: plan.items, pities: plan.pities,
            counters: plan.counters, tallies: plan.tallies, balance: { gems: balance },
        };
        const aRev = this.bumpMeta('a_rev');
        const out: ApiOk = {
            ...this.okResult(reqId, result, now, this.metaInt('save_rev'), aRev),
            delta: [{ path: '/gachaWallet/gems', op: 'replace', value: balance }],
        } as ApiOk;
        sql.exec('INSERT INTO idempotency (idem_key, response_json, created_at) VALUES (?, ?, ?)', idemKey, JSON.stringify(out), now);
        return out;
    }

    private readPity(): Record<string, number> {
        const pity: Record<string, number> = {};
        for (const row of this.ctx.storage.sql.exec<{ counter_key: string; value: number }>('SELECT counter_key, value FROM reward_pity').toArray()) pity[row.counter_key] = Number(row.value);
        return pity;
    }

    private writePity(values: Readonly<Record<string, number>>): void {
        for (const [key, value] of Object.entries(values)) {
            this.ctx.storage.sql.exec('INSERT INTO reward_pity (counter_key, value) VALUES (?, ?) ON CONFLICT(counter_key) DO UPDATE SET value = excluded.value', key, value);
        }
    }

    private finishCmd(reqId: string, idemKey: string, result: unknown, now: number): ApiOk {
        const aRev = this.bumpMeta('a_rev');
        const out = this.okResult(reqId, result, now, this.metaInt('save_rev'), aRev) as ApiOk;
        this.ctx.storage.sql.exec('INSERT INTO idempotency (idem_key, response_json, created_at) VALUES (?, ?, ?)', idemKey, JSON.stringify(out), now);
        return out;
    }

    /**
     * gems 池天命兌換（PROG-2-12541）：用伺服器的累計扣一次資格、驗目標是本池 SSR，寫 server_grant（count 0、cost 0）。
     * 武將由客戶端入冊；同 grantKey 用過回錯、同 idemKey 回原結果。
     */
    private async serverRedeem(reqId: string, args: Record<string, unknown>, idemKey: string, configVer: string, now: number): Promise<ApiResult> {
        const sql = this.ctx.storage.sql;
        const decision = planServerRedeem(args, await loadServerConfig(this.env, configVer), this.readPity());
        if (!decision.ok) return this.failResult(reqId, decision.err, decision.message, now);
        const plan = decision.plan;
        if (sql.exec('SELECT 1 FROM server_grant WHERE grant_key = ?', plan.grantKey).toArray().length > 0) {
            return this.failResult(reqId, API_ERRORS.INVALID_SCHEMA, 'grantKey 已經用過', now);
        }
        this.ctx.storage.transactionSync(() => {
            this.writePity(plan.counters);
            sql.exec(
                'INSERT INTO server_grant (grant_key, pool_id, count, cost_gems, seed_hex, config_ver, items_json, created_at) VALUES (?, ?, 0, 0, ?, ?, ?, ?)',
                plan.grantKey, plan.poolId, '', configVer, JSON.stringify([{ redeem: plan.targetId }]), now,
            );
        });
        return this.finishCmd(reqId, idemKey, { grantKey: plan.grantKey, poolId: plan.poolId, targetId: plan.targetId, tally: plan.tally, counters: plan.counters }, now);
    }

    /**
     * 舊保底搬到伺服器（PROG-2-12542）：每池只收一次（meta legacy_pity:<poolId>），伺服器已在這池抽過就不寫；截斷規則見 planLegacyPityImport。
     */
    private async importLegacyPity(reqId: string, args: Record<string, unknown>, idemKey: string, configVer: string, now: number): Promise<ApiResult> {
        const sql = this.ctx.storage.sql;
        const poolId = typeof args.poolId === 'string' ? args.poolId : '';
        const markKey = `legacy_pity:${poolId}`;
        const done = this.getMeta(markKey) !== undefined;
        const rolled = done || sql.exec('SELECT 1 FROM server_grant WHERE pool_id = ? LIMIT 1', poolId).toArray().length > 0;
        const decision = planLegacyPityImport(args, await loadServerConfig(this.env, configVer), this.readPity(), rolled);
        if (!decision.ok) return this.failResult(reqId, decision.err, decision.message, now);
        const written = decision.plan.write;
        this.ctx.storage.transactionSync(() => {
            this.writePity(written);
            this.setMeta(markKey, String(now));
        });
        return this.finishCmd(reqId, idemKey, { poolId, imported: !rolled, written }, now);
    }

    /**
     * 通商節鉞刷新令（PROG-2-12550）：免費次數（每登入日 1 次）與同季同國紀錄都存在伺服器，超額照價扣 gems。
     * 先算好要不要錢（純函式）再扣款，扣款成功才寫免費次數與刷新紀錄。
     */
    private rivalRefresh(reqId: string, args: Record<string, unknown>, idemKey: string, now: number): ApiResult {
        const sql = this.ctx.storage.sql;
        const fail = (def: ApiErrorDef, message: string) => this.failResult(reqId, def, message, now);
        const wallet = this.wallet();
        let quotaRaw: unknown = null;
        try { quotaRaw = JSON.parse(this.getMeta('paid_feature_quota') ?? 'null'); } catch { quotaRaw = null; }
        const refreshed = (nationId: string, season: number) =>
            sql.exec('SELECT 1 FROM rival_refresh WHERE nation_id = ? AND season = ?', nationId, season).toArray().length > 0;
        const decision = planRivalRefresh(args, normalizePaidFeatureQuota(quotaRaw), refreshed, now, wallet.balance('gems'));
        if (!decision.ok) return fail(decision.err, decision.message);
        const plan = decision.plan;
        if (plan.cost > 0) {
            wallet.ref = { reason: `rival.refreshTrade:${plan.nationId}`, refKind: 'cmd', refId: idemKey };
            if (!wallet.spend('gems', plan.cost)) return fail(API_ERRORS.INSUFFICIENT_BALANCE, `gems 不足，需要 ${plan.cost}`);
        }
        this.setMeta('paid_feature_quota', JSON.stringify(plan.quotaAfter));
        sql.exec(
            'INSERT INTO rival_refresh (nation_id, season, idem_key, cost_gems, created_at) VALUES (?, ?, ?, ?, ?)',
            plan.nationId, plan.season, idemKey, plan.cost, now,
        );
        const balance = wallet.balance('gems');
        const result = { nationId: plan.nationId, season: plan.season, free: plan.free, spent: { gems: plan.cost }, balance: { gems: balance } };
        const aRev = this.bumpMeta('a_rev');
        const out: ApiOk = {
            ...this.okResult(reqId, result, now, this.metaInt('save_rev'), aRev),
            delta: [{ path: '/gachaWallet/gems', op: 'replace', value: balance }],
        } as ApiOk;
        sql.exec('INSERT INTO idempotency (idem_key, response_json, created_at) VALUES (?, ?, ?)', idemKey, JSON.stringify(out), now);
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
        // 新局（PROG-2-12727）：批次帶遊戲編號時，退場過的舊局回 E717；沒見過的編號＝新局，先收起舊局
        const game = this.enterGame(typeof body.gameId === 'string' ? body.gameId : undefined, now);
        if (game === 'retired') return fail(API_ERRORS.PROGRESS_TAKEN_OVER, '這是已經換掉的舊局，請接回雲端進度');

        const policy = this.commandPolicy;
        const lastAtRaw = this.getMeta('rate_credit_at');
        const lastAt = lastAtRaw === undefined ? undefined : Number(lastAtRaw);
        const credit = refillCredit(parseCredit(this.getMeta('rate_credit')), lastAt, now, policy);
        const ackedSeq = this.metaInt('cmd_acked_seq');
        const configRows = await loadConfigVersions(this.env.DB);
        // 獎池幣別決定 reward.roll 的級別（免費池 B 級進重演、付費池 A 級），依命令的配表版本查（PROG-2-12525）
        const bundles = new Map<string, ServerConfigBundle | null>();
        for (const c of commands as CommandRecord[]) {
            const ver = typeof c?.configVer === 'string' ? c.configVer : '';
            if (c?.name === 'reward.roll' && !bundles.has(ver)) bundles.set(ver, await loadServerConfig(this.env, ver));
        }
        const tierContextOf = (r: CommandRecord) => rewardTierContext(() => bundles.get(r.configVer)?.reward ?? null);
        // 共用規則的命令檢查（PROG-2-12717）：結緣提親的雙方，伺服器名冊分片裡年齡已知且未滿 18、已婚或是親屬就拒收
        const sliceBody = (slice: string): Record<string, unknown> | undefined => {
            const row = sql.exec<{ body: string }>('SELECT body FROM b_state WHERE slice = ?', slice).toArray()[0];
            if (!row) return undefined;
            try {
                const body = JSON.parse(row.body) as unknown;
                return body && typeof body === 'object' ? body as Record<string, unknown> : undefined;
            } catch {
                return undefined;
            }
        };
        type FamilyMemberRow = { personId?: unknown; kind?: unknown; parentIds?: unknown };
        let familyMembers: FamilyMemberRow[] | null = null;
        const familyOf = (): FamilyMemberRow[] => {
            if (familyMembers === null) {
                const members = (sliceBody('family')?.familyState as { members?: unknown } | undefined)?.members;
                familyMembers = Array.isArray(members) ? members as FamilyMemberRow[] : [];
            }
            return familyMembers;
        };
        const rosterFactsOf = (generalId: string): SpouseFacts | undefined => {
            const g = sliceBody(`roster:${generalId}`);
            const member = familyOf().find((m) => m?.personId === generalId);
            if (!g && !member) return undefined;
            const parents = [g?.fatherId, g?.motherId, ...(Array.isArray(member?.parentIds) ? member.parentIds : [])].filter((p): p is string => typeof p === 'string' && p.length > 0);
            const age = typeof g?.age === 'number' && Number.isFinite(g.age) ? g.age : undefined;
            return { ...(age === undefined ? {} : { age }), parentIds: parents, married: member?.kind === 'spouse' };
        };
        const ruleCheckOf = (r: CommandRecord) => spouseAgeRejectCode(r, rosterFactsOf);
                // 新帳號對齊（PROG-2-12720）：水位 0、還沒有任何命令紀錄時，從第一筆的序號對齊
        const rebaseIfEmpty = ackedSeq === 0 && sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM command_log').one().n === 0;
        const judged = judgeBatch({ commands: commands as CommandRecord[], ackedSeq, credit, policy, serverNow: now, configStatus: v => decideConfigVer(v, configRows), tierContextOf, rebaseIfEmpty, ruleCheckOf,
            loggedIdemOf: (seq) => sql.exec<{ idem_key: string }>('SELECT idem_key FROM command_log WHERE seq = ?', seq).toArray()[0]?.idem_key });
        if (judged.errorCode === API_ERRORS.INVALID_SCHEMA.code) return fail(API_ERRORS.INVALID_SCHEMA, '命令格式錯誤或序號不連續');
        if (judged.errorCode === API_ERRORS.PROGRESS_TAKEN_OVER.code) return fail(API_ERRORS.PROGRESS_TAKEN_OVER, '這台手機的進度已經被另一台手機接走');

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
        const replayAdjusted = await this.replayBatch(judged.rows, now);
        for (const a of [...judged.anomalies, ...replayAdjusted.anomalies]) {
            await this.env.DB.prepare('INSERT INTO anomaly_log (player_id, code, detail_json, created_at) VALUES (?, ?, ?, ?)')
                .bind(req.playerId, a.code, JSON.stringify(a.detail), now).run();
        }
        if (replayAdjusted.pending) await this.ensureAlarm(Date.now() + 5_000);
        judged.adjusted.push(...replayAdjusted.adjusted);
        await this.maybeTrimCommandLog(now);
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

    /**
     * 預發種子檢查（SRV-01 第 6.1 節）＋抽樣重演（第 4.1 節）。回本批要追加的異常與 adjusted；
     * 超過 CPU 預算的命令標 pending_replay，由 alarm 接著跑。
     */
    private async replayBatch(rows: readonly { seq: number; record: CommandRecord; status: string; reason?: string }[], now: number):
        Promise<{ anomalies: BatchAnomaly[]; adjusted: BatchAdjustment[]; pending: boolean }> {
        const sql = this.ctx.storage.sql;
        const anomalies: BatchAnomaly[] = [];
        const seeds = new Map<number, string | number>();
        const badSeed = new Set<number>();
        for (const row of rows) {
            const ref = row.record.seedRef;
            if (!ref) continue;
            if (ref.kind === 'local') {
                const bad = this.checkLocalSeed(row.seq, ref.seed, ref.batchId);
                if (bad) {
                    anomalies.push({ code: API_ERRORS.SEED_ORDER_VIOLATION.code, detail: { seq: row.seq, ...bad } });
                    badSeed.add(row.seq);
                }
                seeds.set(row.seq, ref.seed);
                continue;
            }
            const batch = sql.exec<{ seeds_json: string; used_upto: number }>('SELECT seeds_json, used_upto FROM seed_batch WHERE batch_id = ?', ref.batchId).toArray()[0];
            const list = batch ? JSON.parse(batch.seeds_json) as (string | number)[] : [];
            if (!batch || !Number.isInteger(ref.index) || ref.index < 0 || ref.index >= list.length) {
                anomalies.push({ code: API_ERRORS.SEED_UNKNOWN.code, detail: { seq: row.seq, batchId: ref.batchId, index: ref.index } });
                badSeed.add(row.seq);
                continue;
            }
            if (ref.index !== batch.used_upto + 1) {
                anomalies.push({ code: API_ERRORS.SEED_ORDER_VIOLATION.code, detail: { seq: row.seq, batchId: ref.batchId, index: ref.index, expected: batch.used_upto + 1 } });
                badSeed.add(row.seq);
            }
            if (ref.index > batch.used_upto) sql.exec('UPDATE seed_batch SET used_upto = ? WHERE batch_id = ?', ref.index, ref.batchId);
            seeds.set(row.seq, list[ref.index]);
        }

        const full = Number(this.getMeta('replay_full_until') ?? 0) > now;
        const picked = selectForReplay(rows as Parameters<typeof selectForReplay>[0], { policy: this.replayPolicy, full, random: this.random })
            .filter(r => !badSeed.has(r.seq));
        const items: ReplayItem[] = picked.map(r => ({ record: r.record, seed: seeds.get(r.seq) }));
        // 有狀態重演（保底）要照序號：前面還有排隊的重演，這批全部排到後面（PROG-2-12525）
        const queued = sql.exec<{ n: number }>("SELECT COUNT(*) AS n FROM command_log WHERE status = 'pending_replay'").one().n;
        const ctx = await this.replayContext(items);
        const run = queued > 0
            ? { verdicts: [] as ReplayVerdict[], pending: items.map(i => i.record.seq) }
            : runReplays(items, this.replayPolicy.cpuBudgetMs, undefined, ctx);
        this.saveRewardPity(ctx.pity);
        this.saveTradeCounts(ctx.tradeCounts);
        for (const seq of run.pending) sql.exec("UPDATE command_log SET status = 'pending_replay' WHERE seq = ?", seq);
        const adjusted: BatchAdjustment[] = [];
        for (const v of this.applyVerdicts(run.verdicts, now, anomalies)) adjusted.push({ seq: v.seq, reason: API_ERRORS.REPLAY_MISMATCH.code });
        // 有狀態 B 級重演（SRV-14 第 5.2、9.2 節，PROG-2-12614）：寫 owned 分片的命令在伺服器分片上執行
        const bRun = this.replayBState(rows, seeds, badSeed, now, anomalies, queued);
        for (const v of this.applyVerdicts(bRun.verdicts, now, anomalies)) adjusted.push({ seq: v.seq, reason: API_ERRORS.REPLAY_MISMATCH.code });
        return { anomalies, adjusted: this.commandPolicy.enforce === 'clamp' ? adjusted : [], pending: run.pending.length > 0 || bRun.pending };
    }

    /**
     * 一段 B 級重演：在同一個交易裡寫回改過的 owned 分片、推進 bstate_replay_seq、標 pending；
     * 中途例外整段不寫；積壓超過上限就降 mirror。還沒登錄任何重演器時什麼都不做。
     */
    private replayBState(
        rows: readonly { seq: number; record: CommandRecord; status: string }[],
        seeds: ReadonlyMap<number, string | number>,
        badSeed: ReadonlySet<number>,
        now: number,
        anomalies: BatchAnomaly[],
        queued: number,
        registry: Readonly<Record<string, BReplayer>> = B_REPLAYERS,
    ): { verdicts: ReplayVerdict[]; pending: boolean } {
        if (Object.keys(registry).length === 0) return { verdicts: [], pending: false };
        const store = new SqlBStateStore(this.ctx.storage.sql);
        if (!store.hasAny()) return { verdicts: [], pending: false };
        const items = [];
        for (const row of rows) {
            if (row.status !== 'logged') break;
            if (!registry[row.record.name] || badSeed.has(row.seq)) continue;
            items.push({ record: row.record, seed: seeds.get(row.seq) });
        }
        if (items.length === 0) return { verdicts: [], pending: false };
        const run = runBReplays(items, store.loadState(), {
            budgetMs: this.replayPolicy.cpuBudgetMs, now, registry, pendingBefore: queued,
        });
        for (const a of run.anomalies) anomalies.push(a);
        if (run.aborted) return { verdicts: [], pending: false };
        this.ctx.storage.transactionSync(() => {
            if (run.lastSeq !== null) store.writeBack(run.writes, run.lastSeq, RULE_VER, now);
            if (run.demote.length > 0) store.demote(run.demote);
            for (const seq of run.pending) this.ctx.storage.sql.exec("UPDATE command_log SET status = 'pending_replay' WHERE seq = ?", seq);
        });
        return { verdicts: run.verdicts, pending: run.pending.length > 0 };
    }

    /** 重演環境：預先讀這批用到的配表包（R2，async），保底讀 reward_pity（PROG-2-12525） */
    private async replayContext(items: readonly ReplayItem[]): Promise<ReplayContext> {
        const configs = new Map<string, ServerConfigBundle | null>();
        for (const item of items) {
            const ver = item.record.configVer;
            if (!configs.has(ver)) configs.set(ver, await loadServerConfig(this.env, ver));
        }
        const pity: Record<string, number> = {};
        for (const row of this.ctx.storage.sql.exec<{ counter_key: string; value: number }>('SELECT counter_key, value FROM reward_pity').toArray()) {
            pity[row.counter_key] = Number(row.value);
        }
        let tradeCounts: Record<string, number> = {};
        try {
            const raw = JSON.parse(this.getMeta('rival_trade_counts') ?? '{}') as unknown;
            if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
                for (const [k, v] of Object.entries(raw as Record<string, unknown>)) if (typeof v === 'number' && Number.isInteger(v)) tradeCounts[k] = v;
            }
        } catch { tradeCounts = {}; }
        return { config: (ver) => configs.get(ver) ?? null, pity, tradeCounts };
    }

    /** 伺服器自己算的保底存回（只寫有變的值） */
    /** 通商次數存回（PROG-2-12551）；只留最近幾季 */
    private saveTradeCounts(counts: Record<string, number> | undefined): void {
        if (!counts) return;
        this.setMeta('rival_trade_counts', JSON.stringify(pruneRivalTradeCounts(counts)));
    }

    private saveRewardPity(pity: Record<string, number>): void {
        const sql = this.ctx.storage.sql;
        for (const [key, value] of Object.entries(pity)) {
            sql.exec('INSERT INTO reward_pity (counter_key, value) VALUES (?, ?) ON CONFLICT(counter_key) DO UPDATE SET value = excluded.value', key, value);
        }
    }

    /** 寫入重演結果：不一致的標 E700、寫異常、開全量重演；回不一致的那些 */
    private applyVerdicts(verdicts: readonly ReplayVerdict[], now: number, anomalies: BatchAnomaly[]): ReplayVerdict[] {
        const bad = verdicts.filter(v => !v.match);
        for (const v of bad) {
            this.ctx.storage.sql.exec('UPDATE command_log SET reason = ? WHERE seq = ?', API_ERRORS.REPLAY_MISMATCH.code, v.seq);
            anomalies.push({ code: API_ERRORS.REPLAY_MISMATCH.code, detail: { seq: v.seq, name: v.name, localHash: v.localHash, serverHash: v.serverHash, enforce: this.commandPolicy.enforce } });
        }
        if (bad.length > 0) this.setMeta('replay_full_until', String(now + this.replayPolicy.fullReplayMs));
        return bad;
    }

    /** alarm：跑完 pending_replay 的命令（同樣受 CPU 預算限制）；回是否還有剩 */
    private async drainPendingReplays(now: number): Promise<boolean> {
        const sql = this.ctx.storage.sql;
        type Row = { seq: number; name: string; args_json: string; idem_key: string; seed_ref_json: string | null; config_ver: string; rule_ver: number; client_time: number; result_hash: string | null };
        const rows = sql.exec<Row>("SELECT seq, name, args_json, idem_key, seed_ref_json, config_ver, rule_ver, client_time, result_hash FROM command_log WHERE status = 'pending_replay' ORDER BY seq").toArray();
        if (rows.length === 0) return false;
        const items: ReplayItem[] = rows.map(r => {
            const seedRef = r.seed_ref_json ? JSON.parse(r.seed_ref_json) as CommandRecord['seedRef'] : undefined;
            let seed: string | number | undefined;
            if (seedRef?.kind === 'local') seed = seedRef.seed;
            if (seedRef?.kind === 'issued') {
                const b = sql.exec<{ seeds_json: string }>('SELECT seeds_json FROM seed_batch WHERE batch_id = ?', seedRef.batchId).toArray()[0];
                seed = b ? (JSON.parse(b.seeds_json) as (string | number)[])[seedRef.index] : undefined;
            }
            const record: CommandRecord = {
                seq: r.seq, name: r.name, args: JSON.parse(r.args_json), idemKey: r.idem_key, seedRef, configVer: r.config_ver,
                ruleVer: r.rule_ver, clientTime: r.client_time, ...(r.result_hash ? { localResultHash: r.result_hash } : {}),
            };
            return { record, seed };
        });
        const ctx = await this.replayContext(items);
        const run = runReplays(items, this.replayPolicy.cpuBudgetMs, undefined, ctx);
        this.saveRewardPity(ctx.pity);
        this.saveTradeCounts(ctx.tradeCounts);
        for (const v of run.verdicts) sql.exec("UPDATE command_log SET status = 'logged' WHERE seq = ?", v.seq);
        const anomalies: BatchAnomaly[] = [];
        this.applyVerdicts(run.verdicts, now, anomalies);
        const playerId = this.getMeta('player_id') ?? '';
        for (const a of anomalies) {
            await this.env.DB.prepare('INSERT INTO anomaly_log (player_id, code, detail_json, created_at) VALUES (?, ?, ?, ?)')
                .bind(playerId, a.code, JSON.stringify(a.detail), now).run();
        }
        return run.pending.length > 0;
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
        const bstate = new SqlBStateStore(this.ctx.storage.sql);
        const raw = row ? JSON.parse(row.body) as unknown : null;
        // owned 分片以伺服器為準組回（SRV-14 第 5.6 節）；換裝置拿到伺服器認可的進度
        const snapshot = raw && typeof raw === 'object' && !Array.isArray(raw) ? bstate.mergeKept(bstate.mergeOwned(raw as Record<string, unknown>), this.keepWhenAbsent) : raw;
        return this.okResult(req.reqId, {
            snapshot,
            anchorHash: row ? row.body_hash : null,
            saveRev,
            aRev,
            authority: { wallet: authorityWallet },
            bstate: bstate.hasAny() ? 'ready' : 'missing',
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
        // 新局（PROG-2-12727）：存檔現有的遊戲編號換了＝新局或舊局，不加存檔欄位
        const npcPlayerId = (snapshot as Record<string, unknown>).npcPlayerId;
        const game = this.enterGame(typeof npcPlayerId === 'string' ? npcPlayerId : undefined, now);
        if (game === 'retired') return fail(API_ERRORS.PROGRESS_TAKEN_OVER, '這份存檔是已經換掉的舊局，請接回雲端進度');

        // 檢查點帶 ackSeq（快照當下已確認的最後一筆命令）；沒帶就用伺服器目前的確認水位（SRV-14 第 5.3 節）
        const rawAck = asRecord(req.body).args && asRecord(asRecord(req.body).args).ackSeq;
        const ackSeq = typeof rawAck === 'number' && Number.isInteger(rawAck) && rawAck >= 0 ? rawAck : this.metaInt('cmd_acked_seq');
        const bstate = new SqlBStateStore(this.ctx.storage.sql);
        if (bstate.isStale(ackSeq)) {
            return fail(API_ERRORS.CHECKPOINT_STALE, `檢查點 ackSeq ${ackSeq} 早於伺服器水位 ${bstate.baseSeq()}，整份忽略`);
        }

        const hash = hashSnapshot(snapshot);
        const text = JSON.stringify(snapshot);
        const rev = this.metaInt('save_rev') + 1;
        let archived: SnapshotRow[] = [];
        let applied!: ReturnType<SqlBStateStore['apply']>;
        let out!: ApiResult<SaveFullResponse>;
        this.ctx.storage.transactionSync(() => {
            archived = new SqlSaveStore(this.ctx.storage.sql).insert(rev, text, hash, now);
            this.setMeta('save_rev', String(rev));
            applied = bstate.apply(snapshot as Record<string, unknown>, ackSeq, RULE_VER, now, this.keepWhenAbsent);
            const { anomalies: _anomalies, ...summary } = applied;
            out = this.okResult<SaveFullResponse>(req.reqId, { hash, saveRev: rev, bstate: summary }, now, rev, this.metaInt('a_rev'));
            this.ctx.storage.sql.exec(
                'INSERT INTO idempotency (idem_key, response_json, created_at) VALUES (?, ?, ?)',
                idemKey, JSON.stringify(out), now,
            );
        });
        for (const a of applied.anomalies) {
            await this.env.DB.prepare('INSERT INTO anomaly_log (player_id, code, detail_json, created_at) VALUES (?, ?, ?, ?)')
                .bind(req.playerId, a.code, JSON.stringify(a.detail), now).run();
        }
        if (archived.length > 0) await this.archiveSnapshots(archived);
        return out;
    }

    /**
     * 遊戲編號（PROG-2-12727）：沒帶或跟目前一樣＝照舊；退場過的舊局＝'retired'；
     * 沒見過的編號＝新局：目前這局的分片與命令紀錄先備份到 game_archive／command_log_archive，
     * 再清掉、確認水位歸 0，新局從序號 1 起算（存檔快照本來就逐版保留）。
     */
    private enterGame(gameId: string | undefined, now: number): 'same' | 'switched' | 'retired' {
        if (!gameId || gameId.length > 128) return 'same';
        const sql = this.ctx.storage.sql;
        const current = this.getMeta('game_id');
        if (current === gameId) return 'same';
        if (sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM game_archive WHERE game_id = ?', gameId).one().n > 0) return 'retired';
        this.ctx.storage.transactionSync(() => {
            if (current) {
                const slices = sql.exec<Record<string, SqlStorageValue>>('SELECT * FROM b_state ORDER BY slice').toArray();
                sql.exec(
                    'INSERT INTO game_archive (game_id, retired_at, acked_seq, save_rev, b_state_json) VALUES (?, ?, ?, ?, ?)',
                    current, now, this.metaInt('cmd_acked_seq'), this.metaInt('save_rev'), JSON.stringify(slices),
                );
                sql.exec(
                    'INSERT INTO command_log_archive (game_id, seq, name, args_json, idem_key, status, reason, server_time) SELECT ?, seq, name, args_json, idem_key, status, reason, server_time FROM command_log',
                    current,
                );
                sql.exec('DELETE FROM command_log');
                sql.exec('DELETE FROM b_state');
                sql.exec("DELETE FROM meta WHERE key = 'bstate_base_seq'");
                this.setMeta('cmd_acked_seq', '0');
            }
            this.setMeta('game_id', gameId);
        });
        return current ? 'switched' : 'same';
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
        const granted = this.ctx.storage.transactionSync(() => {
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
        await this.noteBackupChange();
        return granted;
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
        const reclaimed = this.ctx.storage.transactionSync(() => {
            for (const [currency, n] of entries) {
                wallet.apply(currency, -n, { reason: `reclaim:${order.productId}`, refKind: 'refund', refId: order.refId });
            }
            this.ctx.storage.sql.exec('UPDATE grant_log SET revoked_at = ? WHERE ref_id = ?', now, order.refId);
            const aRev = this.bumpMeta('a_rev');
            return { reclaimed: true, aRev, balance: wallet.snapshot(), locked: locked() };
        });
        await this.noteBackupChange();
        return reclaimed;
    }

    /**
     * 餘額重建（SRV-11 第 2.1 節，admin.rebuildWallet 的 DO 端）：
     * 唯讀 → 依 D1 purchase_ledger 補發缺的 granted、補扣沒扣回的 refunded → 餘額改成帳本加總 → 有差額寫 anomaly_log → 解除唯讀。
     * 對外的管理端點與 Cloudflare Access 保護由 SRV-11 的卡接上。
     */
    /** 每位玩家每天最多封存一次，跟著命令上傳觸發（不必另跑全體掃描） */
    private async maybeTrimCommandLog(now: number): Promise<void> {
        const last = Number(this.getMeta('cmd_trim_at') ?? '0');
        if (now - last < 24 * 3_600_000) return;
        this.setMeta('cmd_trim_at', String(now));
        await this.trimCommandLog(now);
    }

    /**
     * command_log 封存（SRV-12 第 3 章，PROG-2-12292）：同時超過最近 N 筆與保留天數的，壓縮寫到 R2 後從 DO 刪掉。
     * 待重演（pending_replay）的不動，等 alarm 重演完再說。
     */
    async trimCommandLog(now: number, policy: RetentionPolicy = DEFAULT_RETENTION): Promise<{ archived: number; fromSeq?: number; toSeq?: number }> {
        const sql = this.ctx.storage.sql;
        const maxSeq = sql.exec<{ m: number | null }>('SELECT MAX(seq) AS m FROM command_log').one().m ?? 0;
        const lastOld = sql.exec<{ m: number | null }>('SELECT MAX(seq) AS m FROM command_log WHERE server_time < ?', now - policy.commandKeepDays * 24 * 3_600_000).one().m ?? 0;
        const cutoff = commandArchiveCutoff(maxSeq, lastOld, policy.commandKeepRows);
        if (cutoff <= 0) return { archived: 0 };
        const rows = sql
            .exec<Record<string, SqlStorageValue> & { seq: number }>("SELECT * FROM command_log WHERE seq <= ? AND status <> 'pending_replay' ORDER BY seq LIMIT ?", cutoff, COMMAND_ARCHIVE_BATCH)
            .toArray();
        if (rows.length === 0) return { archived: 0 };
        const fromSeq = rows[0].seq;
        const toSeq = rows[rows.length - 1].seq;
        const playerId = this.getMeta('player_id') ?? this.ctx.id.name ?? 'unknown';
        const gz = await new Response(new Blob([JSON.stringify(rows)]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer();
        await this.env.CONTENT.put(commandArchiveKey(playerId, fromSeq, toSeq), gz, { httpMetadata: { contentType: 'application/json', contentEncoding: 'gzip' } });
        sql.exec("DELETE FROM command_log WHERE seq BETWEEN ? AND ? AND status <> 'pending_replay'", fromSeq, toSeq);
        return { archived: rows.length, fromSeq, toSeq };
    }

    /** 帳號刪除到期（SRV-12 第 4.1 節第 4 點，PROG-2-12291）：刪排行榜列，清掉這個 DO 的全部資料與鬧鐘 */
    async purgeAll(playerId: string): Promise<void> {
        await this.env.DB.prepare('DELETE FROM leaderboard WHERE player_id = ?').bind(playerId).run();
        await this.ctx.storage.deleteAlarm();
        await this.ctx.storage.deleteAll();
    }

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

    // ── 預發種子（PROG-2-12472，SRV-01 第 6.1 節、SRV-06 第 5.4 節） ──

    /**
     * 發一批 B 級種子（uint32）並綁用途。同用途還有沒用完的批次就回同一批與進度，
     * 不另發：否則改包過的客戶端可以反覆領新種子、先試算再挑好結果。
     */
    private rngSeeds(req: AuthorityRequest): ApiResult {
        const now = this.clock.now();
        const body = asRecord(req.body);
        const purpose = typeof body.purpose === 'string' && SEED_PURPOSE_RE.test(body.purpose) ? body.purpose : '';
        if (!purpose) return this.failResult(req.reqId, API_ERRORS.INVALID_SCHEMA, 'purpose 格式錯誤', now);
        const count = body.count === undefined ? DEFAULT_SEED_BATCH_COUNT : body.count;
        if (typeof count !== 'number' || !Number.isInteger(count) || count < 1 || count > SEED_BATCH_MAX) {
            return this.failResult(req.reqId, API_ERRORS.INVALID_SCHEMA, `count 須為 1～${SEED_BATCH_MAX} 的整數`, now);
        }
        const sql = this.ctx.storage.sql;
        type Row = { batch_id: string; seeds_json: string; issued_at: number; used_upto: number };
        const open = sql.exec<Row>('SELECT batch_id, seeds_json, issued_at, used_upto FROM seed_batch WHERE purpose = ? ORDER BY issued_at DESC, rowid DESC', purpose)
            .toArray()
            .find(r => r.used_upto < (JSON.parse(r.seeds_json) as unknown[]).length - 1);
        if (open) {
            const result: SeedBatchResponse = { batchId: open.batch_id, purpose, seeds: JSON.parse(open.seeds_json) as number[], usedUpto: open.used_upto, issuedAt: open.issued_at, serverTime: now };
            return this.rankOk(req.reqId, result, now);
        }
        const buf = new Uint32Array(count);
        crypto.getRandomValues(buf);
        const list = Array.from(buf);
        const batchId = `sb-${randomHex(12)}`;
        sql.exec('INSERT INTO seed_batch (batch_id, purpose, seeds_json, issued_at, used_upto) VALUES (?, ?, ?, ?, -1)', batchId, purpose, JSON.stringify(list), now);
        const result: SeedBatchResponse = { batchId, purpose, seeds: list, usedUpto: -1, issuedAt: now, serverTime: now };
        return this.rankOk(req.reqId, result, now);
    }

    /**
     * 本機種子檢查（第 6.1 節第 4 條）：以最新一批預發種子為準。
     * 還沒領過、最新一批還沒用完、或與 deriveLocalSeed(最後一個, seq) 不符，回異常原因；合格回 undefined。
     * 命令用途與批次用途的比對要等命令→用途對照（SRV-14 seedPurpose），本卡先不分用途。
     */
    private checkLocalSeed(seq: number, seed: unknown, batchId?: unknown): { reason: string; expected?: number } | undefined {
        const sql = this.ctx.storage.sql;
        type Row = { seeds_json: string; used_upto: number };
        // 帶批號（PROG-2-12480）就用那一批，不同用途各自推導；沒帶照舊用最新一批
        if (batchId !== undefined) {
            if (typeof batchId !== 'string') return { reason: 'unknown_batch' };
            const named = sql.exec<Row>('SELECT seeds_json, used_upto FROM seed_batch WHERE batch_id = ?', batchId).toArray()[0];
            if (!named) return { reason: 'unknown_batch' };
            return this.checkLocalSeedAgainst(named, seq, seed);
        }
        const latest = sql.exec<Row>('SELECT seeds_json, used_upto FROM seed_batch ORDER BY issued_at DESC, rowid DESC LIMIT 1').toArray()[0];
        if (!latest) return { reason: 'no_issued_batch' };
        return this.checkLocalSeedAgainst(latest, seq, seed);
    }

    private checkLocalSeedAgainst(latest: { seeds_json: string; used_upto: number }, seq: number, seed: unknown): { reason: string; expected?: number } | undefined {
        const list = JSON.parse(latest.seeds_json) as unknown[];
        if (latest.used_upto < list.length - 1) return { reason: 'issued_seed_available' };
        const last = list[list.length - 1];
        if (typeof last !== 'number' || !Number.isInteger(last) || last < 0 || last > 0xffffffff) return { reason: 'issued_seed_not_uint32' };
        const expected = deriveLocalSeed(last, seq);
        return seed === expected ? undefined : { reason: 'local_seed_mismatch', expected };
    }

    // ── 全球排行（PROG-2-11676，SRV-03 第 3.2 節） ──

    private rankOk<T>(reqId: string, result: T, now: number, errorCode?: 'E750' | 'E754'): ApiOk<T> {
        return {
            v: API_PROTOCOL_VERSION, reqId, ok: true, saveRev: this.metaInt('save_rev'), serverTime: now, result,
            ...(errorCode ? { errorCode } : {}),
        };
    }

    private async rankBegin(req: AuthorityRequest): Promise<ApiResult> {
        const now = this.clock.now();
        const body = asRecord(req.body);
        const configVer = body.configVer;
        if (!isRankBoard(body.board) || typeof configVer !== 'string' || !/^[\w.-]{1,64}$/.test(configVer)) {
            return this.failResult(req.reqId, API_ERRORS.INVALID_SCHEMA, 'board 或 configVer 格式錯誤', now);
        }
        const check = validateRankRoster(body.roster);
        if (!check.ok) return this.failResult(req.reqId, API_ERRORS.INVALID_SCHEMA, `陣容格式錯誤：${check.reason}`, now);
        const season = await readRankSeason(this.env.HOT);
        if (!season) return this.failResult(req.reqId, API_ERRORS.MAINTENANCE, '全球排行尚未開放', now);
        if (now >= season.endsAt) return this.failResult(req.reqId, API_ERRORS.RANK_SEASON_CLOSED, '本季已結算', now);
        const roster = body.roster as RankRoster;
        const battleId = `rb-${randomHex(16)}`;
        const seed = randomHex(32);
        const rosterHash = rankRosterHash(roster);
        const expiresAt = now + RANK_TICKET_TTL_MS;
        this.ctx.storage.sql.exec('DELETE FROM rank_ticket WHERE expires_at < ? AND (review IS NULL OR review = \'done\')', now - RANK_TICKET_TTL_MS);
        this.ctx.storage.sql.exec(
            'INSERT INTO rank_ticket (battle_id, board, seed, config_ver, roster_hash, created_at, expires_at, player_id, seed_hex, season_id, roster_json) VALUES (?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?)',
            battleId, body.board, configVer, rosterHash, now, expiresAt, req.playerId, seed, season.id, JSON.stringify(roster),
        );
        const result: RankBeginResponse = { battleId, seed, configVer, ruleVer: RULE_VER, rosterHash, expiresAt };
        return this.rankOk(req.reqId, result, now);
    }

    private async rankSubmit(req: AuthorityRequest): Promise<ApiResult> {
        const now = this.clock.now();
        const body = asRecord(req.body);
        const idemKey = typeof body.idemKey === 'string' && body.idemKey.length > 0 && body.idemKey.length <= 128 ? body.idemKey : '';
        if (!idemKey) return this.failResult(req.reqId, API_ERRORS.INVALID_SCHEMA, '缺少 idemKey', now);
        const hit = this.idemHit(`rank:${idemKey}`, now);
        if (hit) return hit;

        const season = await readRankSeason(this.env.HOT);
        if (!season) return this.failResult(req.reqId, API_ERRORS.MAINTENANCE, '全球排行尚未開放', now);
        if (now >= season.endsAt) return this.failResult(req.reqId, API_ERRORS.RANK_SEASON_CLOSED, '本季已結算', now);

        const battleId = typeof body.battleId === 'string' ? body.battleId : '';
        type TicketRow = { board: string; config_ver: string; expires_at: number; used_at: number | null; seed_hex: string; season_id: string; roster_json: string };
        const ticket = this.ctx.storage.sql.exec<TicketRow>(
            'SELECT board, config_ver, expires_at, used_at, seed_hex, season_id, roster_json FROM rank_ticket WHERE battle_id = ?', battleId,
        ).toArray()[0];
        if (!ticket || ticket.used_at !== null || now > ticket.expires_at || ticket.season_id !== season.id) {
            return this.failResult(req.reqId, API_ERRORS.BATTLE_TICKET_INVALID, '戰票不存在、已使用或已過期', now);
        }

        const log = body.inputLog as BattleInputLog;
        const localScore = body.localScore;
        const localHash = body.localResultHash;
        if (!log || typeof log !== 'object' || !validateBattleInputLog(log).ok || log.steps.length > RANK_LOG_STEPS_MAX
            || typeof localScore !== 'number' || !Number.isFinite(localScore) || typeof localHash !== 'string') {
            return this.failResult(req.reqId, API_ERRORS.INVALID_SCHEMA, '輸入紀錄格式錯誤', now);
        }
        if (log.battleId !== battleId || log.seed !== ticket.seed_hex || log.configVer !== ticket.config_ver || log.ruleVer !== RULE_VER) {
            return this.failResult(req.reqId, API_ERRORS.BATTLE_TICKET_INVALID, '輸入紀錄與戰票不符', now);
        }

        // 從這裡起戰票作廢（不論結果），一張票只交一次
        const roster = JSON.parse(ticket.roster_json) as RankRoster;
        this.ctx.storage.sql.exec('UPDATE rank_ticket SET used_at = ?, log_json = ? WHERE battle_id = ?', now, JSON.stringify(log), battleId);

        // 1. 合理性檢查
        const max = maxPlausibleKillScore(roster);
        if (localScore > max) {
            await this.rankAnomaly(req.playerId, 'E752', { battleId, localScore, max }, now);
            const res = this.failResult(req.reqId, API_ERRORS.BATTLE_SCORE_OUT_OF_RANGE, '分數超過合理上限', now);
            this.storeIdem(`rank:${idemKey}`, res, now);
            return res;
        }

        // 2. 伺服器重演（快速決戰成本低，第一步在請求內跑；全面重演與佇列見第 3.2 節第二步）
        const replay = this.replayWithBond(log, roster);
        this.ctx.storage.sql.exec('UPDATE rank_ticket SET score = ?, result_hash = ? WHERE battle_id = ?', replay.score, replay.outcomeHash, battleId);
        if (replay.outcomeHash !== localHash) {
            await this.rankAnomaly(req.playerId, 'E750', { battleId, localHash, serverHash: replay.outcomeHash }, now);
            const rejected: RankSubmitResponse = { score: replay.score, status: 'rejected', outcomeHash: replay.outcomeHash };
            const res = this.rankOk(req.reqId, rejected, now, 'E750');
            this.storeIdem(`rank:${idemKey}`, res, now);
            return res;
        }

        // 3. 寫榜：前段名次與抽樣先進審核區；只保留個人最佳
        const db = this.env.DB;
        const higher = await db.prepare("SELECT COUNT(*) AS n FROM leaderboard WHERE season_id = ? AND board = ? AND status IN ('public','review') AND score > ? AND player_id <> ?")
            .bind(season.id, ticket.board, replay.score, req.playerId).first<{ n: number }>();
        const above = Number(higher?.n ?? 0);
        const review = above < this.rankPolicy.reviewTop || rankSampleHit(battleId, this.rankPolicy.samplePercent);
        const status: RankSubmitResponse['status'] = review ? 'review' : 'public';
        const write = await db.prepare(
            'INSERT INTO leaderboard (season_id, board, player_id, score, battle_id, status, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?) '
            + 'ON CONFLICT(season_id, board, player_id) DO UPDATE SET score = excluded.score, battle_id = excluded.battle_id, status = excluded.status, updated_at = excluded.updated_at '
            + 'WHERE excluded.score > leaderboard.score',
        ).bind(season.id, ticket.board, req.playerId, replay.score, battleId, status, now).run();
        const written = (write.meta.changes ?? 0) > 0;
        let result: RankSubmitResponse;
        if (written) {
            result = { score: replay.score, status, outcomeHash: replay.outcomeHash, ...(status === 'public' ? { rank: above + 1 } : {}) };
            if (review) {
                this.ctx.storage.sql.exec("UPDATE rank_ticket SET review = 'pending' WHERE battle_id = ?", battleId);
                // alarm 用真實時間排程（測試替身時鐘不影響排程）
                await this.ensureAlarm(Date.now() + 5_000);
            }
        } else {
            const best = await db.prepare('SELECT status FROM leaderboard WHERE season_id = ? AND board = ? AND player_id = ?')
                .bind(season.id, ticket.board, req.playerId).first<{ status: RankSubmitResponse['status'] }>();
            result = { score: replay.score, status: best?.status ?? 'public', outcomeHash: replay.outcomeHash };
        }
        const res = this.rankOk(req.reqId, result, now, written && review ? 'E754' : undefined);
        this.storeIdem(`rank:${idemKey}`, res, now);
        return res;
    }

    /** alarm 入口：重演、排行審核照舊；最後處理每日冷備份（到點就寫，沒到點就把午夜的 alarm 排回去） */
    async alarm(): Promise<void> {
        try {
            await this.reviewAlarm();
        } finally {
            await this.backupAlarm();
        }
    }

    /** 審核區二次重演：一次 alarm 只跑一場，還有就再排下一次（SRV-08 第 6.5 節：分段控制 CPU） */
    private async reviewAlarm(): Promise<void> {
        const now = this.clock.now();
        const moreReplays = await this.drainPendingReplays(now);
        if (moreReplays) await this.ctx.storage.setAlarm(Date.now() + 5_000);
        type PendingRow = { battle_id: string; board: string; player_id: string; season_id: string; roster_json: string; log_json: string; result_hash: string };
        const row = this.ctx.storage.sql.exec<PendingRow>(
            "SELECT battle_id, board, player_id, season_id, roster_json, log_json, result_hash FROM rank_ticket WHERE review = 'pending' ORDER BY created_at LIMIT 1",
        ).toArray()[0];
        if (!row) return;
        const again = this.replayWithBond(JSON.parse(row.log_json) as BattleInputLog, JSON.parse(row.roster_json) as RankRoster);
        const ok = again.outcomeHash === row.result_hash;
        await this.env.DB.prepare("UPDATE leaderboard SET status = ?, updated_at = ? WHERE season_id = ? AND board = ? AND player_id = ? AND battle_id = ? AND status = 'review'")
            .bind(ok ? 'public' : 'rejected', now, row.season_id, row.board, row.player_id, row.battle_id).run();
        if (!ok) await this.rankAnomaly(row.player_id, 'E750', { battleId: row.battle_id, stage: 'second-replay', stored: row.result_hash, replayed: again.outcomeHash }, now);
        this.ctx.storage.sql.exec("UPDATE rank_ticket SET review = 'done' WHERE battle_id = ?", row.battle_id);
        const more = this.ctx.storage.sql.exec("SELECT 1 AS x FROM rank_ticket WHERE review = 'pending' LIMIT 1").toArray().length > 0;
        if (more) await this.ctx.storage.setAlarm(Date.now() + 5_000);
    }

    // ── 玩家資料匯出（PROG-2-12340，SRV-12 第 5 章） ──

    private async accountExport(req: AuthorityRequest): Promise<AuthorityResponse> {
        const now = this.clock.now();
        const last = this.metaInt('export_at');
        if (last > 0 && now - last < EXPORT_COOLDOWN_MS) {
            const notBefore = last + EXPORT_COOLDOWN_MS;
            return { kind: 'rateLimited', detail: { scope: 'player', class: req.cls, retryAfterMs: notBefore - now, notBefore, level: 1 } };
        }
        const sql = this.ctx.storage.sql;
        const all = (q: string) => sql.exec<Record<string, SqlStorageValue>>(q).toArray();
        const data = {
            v: EXPORT_VERSION,
            playerId: req.playerId,
            exportedAt: now,
            ...(await collectD1Export(this.env.DB, req.playerId)),
            save: {
                snapshot: all('SELECT rev, body, created_at FROM save_snapshot ORDER BY rev DESC LIMIT 1')[0] ?? null,
                commands: all('SELECT seq, name, args_json, config_ver, rule_ver, client_time, server_time, status, reason FROM command_log ORDER BY seq'),
            },
            wallet: {
                balance: Object.fromEntries(all('SELECT currency, balance FROM wallet').map(r => [r.currency, r.balance])),
                ledger: all('SELECT currency, delta, balance_after, reason, ref_kind, created_at FROM wallet_ledger ORDER BY id'),
                grants: all('SELECT source, product_id, granted_json, granted_at, revoked_at FROM grant_log ORDER BY granted_at'),
                purchaseLimits: all('SELECT product_id, period_key, count FROM purchase_limit'),
            },
            gacha: all('SELECT pool_id, pity_count, soft_count FROM gacha_state'),
            dialogue: { personal: all('SELECT key_hash, lines_json, created_at FROM personal_dialogue ORDER BY created_at') },
            memoryTags: all('SELECT general_id, tags_json, updated_at FROM memory_tags'),
        };
        const token = newExportToken();
        const key = exportFileKey(req.playerId, token);
        const gz = await new Response(new Blob([JSON.stringify(data)]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer();
        await this.env.CONTENT.put(key, gz, { httpMetadata: { contentType: 'application/json', contentEncoding: 'gzip' } });
        const expiresAt = now + EXPORT_LINK_TTL_MS;
        await this.env.HOT.put(exportKvKey(token), JSON.stringify({ key, expiresAt }), { expirationTtl: Math.ceil(EXPORT_LINK_TTL_MS / 1000) });
        this.setMeta('export_at', String(now));
        return { kind: 'ok', result: { downloadPath: exportDownloadPath(token), expiresAt, nextAllowedAt: now + EXPORT_COOLDOWN_MS }, saveRev: this.metaInt('save_rev') };
    }

    // ── 每日冷備份（PROG-2-12296，SRV-11 第 3 章） ──

    /** alarm 只有一個：排比現有更早的時間才改，不會把重演的 5 秒 alarm 擠到午夜後 */
    async ensureAlarm(at: number): Promise<void> {
        const cur = await this.ctx.storage.getAlarm();
        if (cur === null || cur > at) await this.ctx.storage.setAlarm(at);
    }

    /** 有新的存檔快照或帳本列、且還沒排冷備份：記下當天日期，alarm 排到下一個 UTC 午夜；回是否新排 */
    async noteBackupChange(): Promise<boolean> {
        if (this.getMeta('backup_due')) return false;
        const { rev, ledgerId } = this.backupMarks();
        if (rev === this.metaInt('backup_rev') && ledgerId === this.metaInt('backup_ledger_id')) return false;
        const now = this.clock.now();
        const due = nextUtcMidnight(now);
        this.setMeta('backup_due', String(due));
        this.setMeta('backup_day', utcDayOf(now));
        // alarm 用真實時間排程（測試替身時鐘只決定到點與否）
        await this.ensureAlarm(Date.now() + (due - now));
        return true;
    }

    /** 寫冷備份：最新快照、上次備份後的帳本列、目前餘額；沒變動回 null */
    async runDailyBackup(): Promise<{ key: string; ledgerRows: number; snapshotRev: number } | null> {
        const now = this.clock.now();
        const sql = this.ctx.storage.sql;
        const day = this.getMeta('backup_day') ?? utcDayOf(now);
        sql.exec("DELETE FROM meta WHERE key IN ('backup_due', 'backup_day')");
        const { rev, ledgerId } = this.backupMarks();
        const lastLedger = this.metaInt('backup_ledger_id');
        if (rev === this.metaInt('backup_rev') && ledgerId === lastLedger) return null;
        const playerId = this.getMeta('player_id') ?? this.ctx.id.name ?? 'unknown';
        const snapshot = sql.exec<Record<string, SqlStorageValue>>('SELECT rev, body, body_hash, created_at FROM save_snapshot ORDER BY rev DESC LIMIT 1').toArray()[0] ?? null;
        const ledger = sql.exec<Record<string, SqlStorageValue>>('SELECT * FROM wallet_ledger WHERE id > ? ORDER BY id', lastLedger).toArray();
        const wallet = Object.fromEntries(sql.exec<{ currency: string; balance: number }>('SELECT currency, balance FROM wallet').toArray().map(r => [r.currency, r.balance]));
        const body = JSON.stringify({ v: DO_BACKUP_VERSION, playerId, day, createdAt: now, snapshot, ledger, wallet });
        const gz = await new Response(new Blob([body]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer();
        const key = doBackupKey(day, playerId);
        await this.env.CONTENT.put(key, gz, { httpMetadata: { contentType: 'application/json', contentEncoding: 'gzip' } });
        this.setMeta('backup_rev', String(rev));
        this.setMeta('backup_ledger_id', String(ledgerId));
        return { key, ledgerRows: ledger.length, snapshotRev: rev };
    }

    /** 重演時帶伺服器自己的好感資料（最新存檔的 friendshipPairs）；沒資料則標為無法核對 */
    private replayWithBond(log: BattleInputLog, roster: RankRoster) {
        if (!log.bondMorale) return replayRankBattle(log, roster);
        const body = new SqlSaveStore(this.ctx.storage.sql).latest()?.body;
        const lookup = bondPairLookupFromSnapshot(body);
        return replayRankBattle(log, roster, lookup.pairValue, lookup.available);
    }

    private backupMarks(): { rev: number; ledgerId: number } {
        const sql = this.ctx.storage.sql;
        const rev = sql.exec<{ m: number | null }>('SELECT MAX(rev) AS m FROM save_snapshot').one().m ?? 0;
        const ledgerId = sql.exec<{ m: number | null }>('SELECT MAX(id) AS m FROM wallet_ledger').one().m ?? 0;
        return { rev, ledgerId };
    }

    private async backupAlarm(): Promise<void> {
        const due = Number(this.getMeta('backup_due') ?? 0);
        if (!due) return;
        const now = this.clock.now();
        if (now >= due) await this.runDailyBackup();
        else await this.ensureAlarm(Date.now() + (due - now));
    }

    private async rankAnomaly(playerId: string, code: string, detail: Record<string, unknown>, now: number): Promise<void> {
        await this.env.DB.prepare('INSERT INTO anomaly_log (player_id, code, detail_json, created_at) VALUES (?, ?, ?, ?)')
            .bind(playerId, code, JSON.stringify(detail), now).run();
    }

    private storeIdem(key: string, res: ApiResult, now: number): void {
        this.ctx.storage.sql.exec('INSERT OR REPLACE INTO idempotency (idem_key, response_json, created_at) VALUES (?, ?, ?)', key, JSON.stringify(res), now);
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

    /**
     * 從 R2 冷備份還原（SRV-11 第 3 章、第 3.1 節演練；PROG-2-12343）：只寫進空的 DO，
     * 維護狀態下寫回快照與帳本，餘額改成帳本加總後與備份當時的餘額比對。對外管理端點另開卡。
     */
    async restoreFromBackup(plan: RestorePlan): Promise<RestoreReport> {
        this.setMeta('maintenance', '1');
        try {
            return applyRestorePlan(this.ctx.storage.sql, fn => this.ctx.storage.transactionSync(fn), this.wallet(), plan);
        } finally {
            this.setMeta('maintenance', '0');
        }
    }
}

/** 種子批次用途格式（SRV-06 第 5.4 節） */
const SEED_PURPOSE_RE = /^[a-z][a-z0-9_.-]{0,31}$/;

function randomHex(bytes: number): string {
    const buf = new Uint8Array(bytes);
    crypto.getRandomValues(buf);
    return Array.from(buf, b => b.toString(16).padStart(2, '0')).join('');
}

/** 抽樣：依 battleId 雜湊決定，同一場結果固定 */
export function rankSampleHit(battleId: string, percent: number): boolean {
    if (percent <= 0) return false;
    if (percent >= 100) return true;
    return parseInt(sha256Hex(`rank-sample:${battleId}`).slice(0, 8), 16) % 100 < percent;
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
