/**
 * PlayerAuthority：每位玩家一個 Durable Object（SQLite），名稱＝playerId（doc_spec_1617 SRV-09 第 2 章）。
 *
 * PROG-2-11665 骨架範圍：
 * - 建構時跑 DO 遷移（schema.ts，meta.schema_ver，可重入）。
 * - 第 3 層限流：冷卻鎖 → 令牌桶 → 同時進行中上限（SRV-10 第 4.2 節）；pay、llm 的冷卻寫進 DO 儲存。
 * - 命令處理器（LocalApiAdapter＋SQL ports）由 PROG-2-11668 起接上；這裡不註冊任何 debug.* 命令，
 *   也不 import SaveCommands／ApiSaveGateway／createLocalApi（它們會經 GameSession 拉進 cc）。
 *
 * Unity 對照：像每位玩家一個常駐的 ServerAuthority MonoBehaviour，自帶一顆 SQLite 存檔。
 */
import { DurableObject } from 'cloudflare:workers';
import type { Env } from '../env';
import { systemClock, cryptoRandom, type Clock, type RandomSource } from '../clock';
import { DEFAULT_RATE_LIMITS, PERSISTED_COOLDOWN_CLASSES, type RateClass, type RateLimitedDetail } from '../ratelimit/policies';
import { EMPTY_COOLDOWN, gate, onSuccess, type BucketState, type CooldownState } from '../ratelimit/cooldown';
import { latestSchemaVersion, readSchemaVersion, runDoMigrations, type MigrationReport } from './schema';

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
    | { kind: 'ok'; result: unknown; saveRev: number };

const COOLDOWN_KEY = (cls: RateClass) => `cooldown:${cls}`;

export class PlayerAuthority extends DurableObject<Env> {
    private readonly cooldowns = new Map<RateClass, CooldownState>();
    private readonly buckets = new Map<RateClass, BucketState>();
    private readonly inFlight = new Map<RateClass, number>();
    private lastMigration: MigrationReport = { from: 0, to: 0, applied: [] };
    clock: Clock = systemClock;
    random: RandomSource = cryptoRandom;

    constructor(ctx: DurableObjectState, env: Env) {
        super(ctx, env);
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

    /** 端點處理；骨架階段一律回維護中，各端點由後續卡接上 */
    private async dispatch(req: AuthorityRequest): Promise<AuthorityResponse> {
        return { kind: 'fail', code: 'E104', message: `${req.path} 尚未開放` };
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
