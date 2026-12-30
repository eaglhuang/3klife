/**
 * 3kLife Worker 入口（doc_spec_1617 SRV-09、doc_spec_1614 SRV-06 第 3 章、doc_spec_1618 SRV-10 第 8 章）。
 *
 * 一個請求的關卡順序：本體大小（E007）→ 驗 JWT（E790／E791）→ 第 2 層限流 binding（E008 route）
 * → 綁帳號門檻（E795，不進 DO）→ 額度降級（E709／本機台詞／E008 global）→ PlayerAuthority（冷卻、令牌桶、執行）。
 *
 * Unity 對照：像一個 Gateway 場景，只負責驗票、排隊與分流，真正的遊戲邏輯在每位玩家自己的 Authority 物件裡。
 */
import { CONTENT_MANIFEST_KV_KEY, diffContentManifest, parseCatalog, parseHave } from './content/ContentManifest';
import { purgeDueAccounts, requestDeletion } from './auth/AccountDeletion';
import { DEFAULT_RETENTION, R2_ARCHIVE_PREFIXES, purgeOldAnomalies, sweepR2 } from './retention/Retention';
import { DO_BACKUP_DAYS, DO_BACKUP_PREFIX } from './retention/DoBackup';
import { EXPORT_DOWNLOAD_ROUTE, EXPORT_FILE_DAYS, EXPORT_PREFIX, handleExportDownload } from './auth/AccountExport';
import { retireConfigVersions } from './commands/ConfigVersions';
import { closeEndedSeason, isRankBoard, readBoard, readRankSeason } from './rank/RankBoard';
import { API_COMMANDS } from '../../assets/scripts/shared/api/ApiCommands';
import { tierOf, type CommandTier } from '../../assets/scripts/shared/api/CommandTier';
import { checkLinkRequired, WEB_REFRESH_COOKIE, WEB_REFRESH_COOKIE_ATTRS } from '../../assets/scripts/shared/api/AccountLinkPolicy';
import type { AccessClaims, CommandBatchResponse, ManifestResponse, RankBoardResponse } from '../../assets/scripts/shared/api/ServerProtocol';
import type { Env } from './env';
import { systemClock, cryptoRandom, type Clock, type RandomSource } from './clock';
import { API_ERRORS, API_PROTOCOL_VERSION, fail, json, ok, rateLimited, readJsonBody, reqIdOf } from './http';
import { DEFAULT_RATE_LIMITS, rateClassOfRoute, type RateClass } from './ratelimit/policies';
import { cooldownDelay } from './ratelimit/cooldown';
import { decideQuota, quotaRouteKind, readQuotaMode } from './quota/degrade';
import { safeLog } from './log/redact';
import { signingKeysFrom, verifyAccessToken } from './auth/jwt';
import { AuthService, type AuthOutcome } from './auth/AuthService';
import { GoogleIdentityVerifier, type IdentityVerifier } from './auth/identity';
import { turnstileFrom, type TurnstileVerifier } from './auth/turnstile';
import type { AuthorityResponse } from './do/PlayerAuthority';
import { GooglePlayHttpApi, type GooglePlayApi } from './iap/GooglePlayApi';
import { GooglePlayService } from './iap/GooglePlayService';
import { runAlertChecks } from './ops/Alerts';
import { crashIngestEnabled, ingestCrash, opsTokenOk, purgeOldCrashes, topCrashes, validateCrashBatch } from './crash/CrashIntake';

export { PlayerAuthority } from './do/PlayerAuthority';
import { CRON_REGRANT, SERVICE_NAME } from './constants';
import { allowedOrigin, preflightResponse, withCors } from './cors';


/** 測試可替換的依賴（正式環境用預設值） */
export interface WorkerDeps {
    clock: Clock;
    random: RandomSource;
    identity?: IdentityVerifier;
    /** Turnstile siteverify（測試用假的；正式環境由 TURNSTILE_* 設定建立，預設關閉） */
    turnstile?: TurnstileVerifier;
    /** Google Play Developer API（測試用假的；正式環境由 GOOGLE_PLAY_* 設定建立） */
    googlePlay?: GooglePlayApi;
}

const defaultDeps: WorkerDeps = { clock: systemClock, random: cryptoRandom };

function bearer(req: Request): string | undefined {
    const h = req.headers.get('authorization') ?? '';
    const m = /^Bearer\s+(.+)$/i.exec(h);
    return m ? m[1].trim() : undefined;
}

function cookieValue(req: Request, name: string): string | undefined {
    const raw = req.headers.get('cookie');
    if (!raw) return undefined;
    for (const part of raw.split(';')) {
        const [k, ...v] = part.trim().split('=');
        if (k === name) return v.join('=');
    }
    return undefined;
}

/** 第 2 層限流擋下時（scope:'route'）也給錯開過的秒數 */
function routeLimited(reqId: string, cls: RateClass, now: number, random: RandomSource): Response {
    const retryAfterMs = cooldownDelay(1, DEFAULT_RATE_LIMITS.classes[cls], random);
    return rateLimited(reqId, { scope: 'route', class: cls, retryAfterMs, notBefore: now + retryAfterMs, level: 1 }, now);
}

/** auth 結果轉回應：Web 的更新權杖只放 HttpOnly cookie，本體為空字串（SRV-06 第 5.1.1 節第 6 點） */
function authResponse(reqId: string, out: AuthOutcome, now: number): Response {
    if (!out.ok) return fail(reqId, out.err, out.message, now);
    if (out.platform === 'web') {
        const cookie = `${WEB_REFRESH_COOKIE}=${out.pair.refreshToken}; ${WEB_REFRESH_COOKIE_ATTRS}; Max-Age=${Math.floor((out.pair.refreshExpiresAt - now) / 1000)}`;
        const res = ok(reqId, { ...out.pair, refreshToken: '' }, now);
        res.headers.append('set-cookie', cookie);
        return res;
    }
    return ok(reqId, out.pair, now);
}

function authorityToResponse(reqId: string, res: AuthorityResponse, now: number): Response {
    if (res.kind === 'rateLimited') return rateLimited(reqId, res.detail, now);
    if (res.kind === 'api') return json(res.result);
    if (res.kind === 'fail') return fail(reqId, res.code === 'E105' ? API_ERRORS.COMMAND_UNKNOWN : API_ERRORS.MAINTENANCE, res.message, now);
    return ok(reqId, res.result, now, res.saveRev);
}

async function handleAuth(path: string, req: Request, env: Env, deps: WorkerDeps, now: number): Promise<Response> {
    const ip = req.headers.get('cf-connecting-ip') ?? 'unknown';
    const parsed = await readJsonBody(req);
    if (!parsed.ok) return fail('', parsed.code === 'E007' ? API_ERRORS.PAYLOAD_TOO_LARGE : API_ERRORS.INVALID_SCHEMA, '請求格式錯誤', now);
    const reqId = reqIdOf(parsed.body);
    const { success } = await env.RL_AUTH.limit({ key: `ip:${ip}` });
    if (!success) return routeLimited(reqId, 'auth', now, deps.random);
    const keys = signingKeysFrom(env);
    if (keys.length === 0) return fail(reqId, API_ERRORS.MAINTENANCE, '登入服務尚未設定', now);
    const auth = new AuthService(env.DB, keys[0], deps.identity ?? new GoogleIdentityVerifier(splitIds(env.GOOGLE_CLIENT_IDS)));
    if (path === '/api/v1/auth/guest') {
        const gate = { turnstile: turnstileFrom(env, deps.turnstile), remoteIp: ip === 'unknown' ? undefined : ip };
        return authResponse(reqId, await auth.guest(parsed.body, now, gate), now);
    }
    if (path === '/api/v1/auth/restore') return authResponse(reqId, await auth.restore(parsed.body, now), now);
    const body = parsed.body as { refreshToken?: string; deviceId?: unknown };
    const token = body.refreshToken || cookieValue(req, WEB_REFRESH_COOKIE);
    return authResponse(reqId, await auth.refresh(token, body.deviceId, now), now);
}

/** 沒有 Play Console 服務帳戶時回 undefined（端點回 E104「尚未開放」） */
export function googlePlayApiOf(env: Env, deps: Pick<WorkerDeps, 'googlePlay' | 'clock'>): GooglePlayApi | undefined {
    if (deps.googlePlay) return deps.googlePlay;
    if (!env.GOOGLE_PLAY_PACKAGE || !env.GOOGLE_SERVICE_ACCOUNT_JSON) return undefined;
    return new GooglePlayHttpApi(env.GOOGLE_PLAY_PACKAGE, env.GOOGLE_SERVICE_ACCOUNT_JSON, (input, init) => fetch(input, init), () => deps.clock.now());
}

function splitIds(raw: string | undefined): string[] {
    return (raw ?? '')
        .split(',')
        .map(s => s.trim())
        .filter(Boolean);
}

async function handleApi(path: string, req: Request, env: Env, deps: WorkerDeps, now: number): Promise<Response> {
    const parsed = req.method === 'GET' ? ({ ok: true, body: {} } as const) : await readJsonBody(req);
    if (!parsed.ok) return fail('', parsed.code === 'E007' ? API_ERRORS.PAYLOAD_TOO_LARGE : API_ERRORS.INVALID_SCHEMA, '請求格式錯誤', now);
    const body = parsed.body as Record<string, unknown>;
    const reqId = reqIdOf(body);

    // 驗 JWT（純 CPU，先於任何儲存）
    const token = bearer(req);
    if (!token) return fail(reqId, API_ERRORS.AUTH_TOKEN_INVALID, '缺少存取權杖', now);
    const verified = await verifyAccessToken(token, signingKeysFrom(env), now);
    if (!verified.ok) {
        return fail(reqId, verified.code === 'E790' ? API_ERRORS.AUTH_TOKEN_EXPIRED : API_ERRORS.AUTH_TOKEN_INVALID, '存取權杖無效或已過期', now);
    }
    const claims: AccessClaims = verified.claims;

    const cls = rateClassOfRoute(path);
    if (!cls) return fail(reqId, API_ERRORS.INVALID_SCHEMA, '沒有這個端點', now);

    // 第 2 層：Rate Limiting binding，鍵＝`${sub}:${class}`（只有 pay、llm 有 binding）
    const binding = cls === 'pay' ? env.RL_PAY : cls === 'llm' ? env.RL_LLM : undefined;
    if (binding && !(await binding.limit({ key: `${claims.sub}:${cls}` })).success) return routeLimited(reqId, cls, now, deps.random);

    // /cmd：命令名與級別
    let tier: CommandTier | undefined;
    if (path === '/api/v1/cmd') {
        const cmd = typeof body.cmd === 'string' ? body.cmd : '';
        if (cmd.startsWith('debug.')) return fail(reqId, API_ERRORS.DEBUG_UNAVAILABLE, '正式環境不提供 debug 命令', now);
        if (!(cmd in API_COMMANDS)) return fail(reqId, API_ERRORS.COMMAND_UNKNOWN, `未知命令 ${cmd}`, now);
        tier = tierOf(cmd, body.args);
    }

    // 綁帳號門檻（PROG-2-11862，SRV-06 第 5.1.1 節）：未綁定回 E795，不進 PlayerAuthority
    const linkAction = tier ? { route: '/api/v1/cmd' as const, tier: tier as CommandTier } : { route: path };
    const linkCheck = checkLinkRequired(linkAction, claims.lnk === 1);
    if (!linkCheck.ok) return fail(reqId, API_ERRORS.AUTH_LINK_REQUIRED, '請先綁定帳號', now);

    // 帳號刪除申請（PROG-2-12291，SRV-12 第 4 章）：只動 D1，不進 PlayerAuthority
    if (path === '/api/v1/account/delete') {
        const out = await requestDeletion(env.DB, deps.identity ?? new GoogleIdentityVerifier(splitIds(env.GOOGLE_CLIENT_IDS)), claims, body, now);
        return out.ok ? ok(reqId, out.result, now) : fail(reqId, out.err, out.message, now);
    }

    if (path === '/api/v1/auth/link') {
        const keys = signingKeysFrom(env);
        const auth = new AuthService(env.DB, keys[0], deps.identity ?? new GoogleIdentityVerifier(splitIds(env.GOOGLE_CLIENT_IDS)));
        return authResponse(reqId, await auth.link(claims, body, now), now);
    }

    // 額度降級（SRV-02 第 9.1 節）
    const quota = decideQuota(await readQuotaMode(env.HOT, env.QUOTA_MODE, now), quotaRouteKind(path, tier));
    if (quota.action === 'globalBusy') {
        const retryAfterMs = cooldownDelay(1, DEFAULT_RATE_LIMITS.classes[cls], deps.random);
        return rateLimited(reqId, { scope: 'global', class: cls, retryAfterMs, notBefore: now + retryAfterMs, level: 1 }, now);
    }
    if (quota.action === 'degradeB') {
        const res: CommandBatchResponse = {
            v: API_PROTOCOL_VERSION,
            reqId,
            ok: true,
            saveRev: 0,
            ackSeq: -1,
            delta: [],
            adjusted: [],
            serverTime: now,
            errorCode: API_ERRORS.QUOTA_DEGRADED.code,
        };
        return json(res);
    }
    if (quota.action === 'localDialogueOnly') return ok(reqId, { localOnly: true, lines: [] }, now);

    // Google Play 收據（PROG-2-11673，SRV-02 第 6 章）：D1 帳本兩段式發貨，DO 只負責入帳
    if (path === '/api/v1/iap/google/verify') {
        const api = googlePlayApiOf(env, deps);
        if (!api) return fail(reqId, API_ERRORS.MAINTENANCE, 'Google Play 購買尚未開放', now);
        const out = await new GooglePlayService(env, api).verify(claims.sub, body, now);
        return out.ok ? ok(reqId, out.result, now) : fail(reqId, out.err, out.message, now);
    }

    // 內容包清單（PROG-2-11670，SRV-01 第 7 章）：只讀 KV 版本清單、回 CDN 位址，不進 PlayerAuthority
    if (path === '/api/v1/content/manifest') {
        const have = parseHave(body.have);
        if (!have) return fail(reqId, API_ERRORS.INVALID_SCHEMA, 'have 格式錯誤', now);
        const cdnBase = (env.CONTENT_CDN_BASE ?? '').trim();
        if (!cdnBase.startsWith('https://')) return fail(reqId, API_ERRORS.MAINTENANCE, '內容 CDN 尚未設定', now);
        const catalog = parseCatalog(await env.HOT.get(CONTENT_MANIFEST_KV_KEY, { type: 'json', cacheTtl: 60 }));
        const res: ManifestResponse = { ...diffContentManifest(have, catalog, cdnBase), serverTime: now };
        return ok(reqId, res, now);
    }

    // 全球排行讀榜（PROG-2-11676）：Worker 只讀公開名次；寫榜只在 PlayerAuthority
    if (path === '/api/v1/rank/board') {
        const season = await readRankSeason(env.HOT);
        if (!season) return fail(reqId, API_ERRORS.MAINTENANCE, '全球排行尚未開放', now);
        const q = new URL(req.url).searchParams;
        const board = q.get('board') ?? 'kills';
        if (!isRankBoard(board)) return fail(reqId, API_ERRORS.INVALID_SCHEMA, 'board 錯誤', now);
        const seasonId = q.get('season') ?? season.id;
        if (!/^[\w.-]{1,64}$/.test(seasonId)) return fail(reqId, API_ERRORS.INVALID_SCHEMA, 'season 錯誤', now);
        const res: RankBoardResponse = { seasonId, board, entries: await readBoard(env.DB, seasonId, board, Number(q.get('limit') ?? 50)) };
        return ok(reqId, res, now);
    }

    const stub = env.PLAYER_AUTHORITY.get(env.PLAYER_AUTHORITY.idFromName(claims.sub));
    const res = await stub.handle({ path, cls, reqId, playerId: claims.sub, body });
    return authorityToResponse(reqId, res, now);
}

export async function route(req: Request, env: Env, deps: WorkerDeps = defaultDeps): Promise<Response> {
    // 跨來源（PROG-2-12501）：預檢直接回；其他回應補標頭
    const origin = allowedOrigin(req.headers.get('origin'), env);
    if (req.method === 'OPTIONS') return preflightResponse(origin);
    return withCors(await routeInner(req, env, deps), origin);
}

const CRASH_ROUTE = '/api/v1/crash';
const CRASH_TOP_ROUTE = '/api/v1/ops/crash/top';
const CRASH_MAX_BODY = 8 * 1024;

/** 錯誤收件口：格式錯回 400；其他一律 202（開關關、超額、資料庫壞都不讓遊戲端重試或卡住） */
async function handleCrash(req: Request, env: Env, now: number): Promise<Response> {
    const text = await req.text();
    if (text.length > CRASH_MAX_BODY) return json({ ok: false, errorCode: 'E100', message: 'too large' }, 400);
    let body: unknown;
    try { body = JSON.parse(text); } catch { return json({ ok: false, errorCode: 'E100', message: 'bad json' }, 400); }
    const check = validateCrashBatch(body);
    if (!check.ok) return json({ ok: false, errorCode: 'E100', message: check.reason }, 400);
    if (!crashIngestEnabled(env.CRASH_INGEST) || !env.CRASH_DB) return json({ ok: true, accepted: 0 }, 202);
    try {
        const out = await ingestCrash(env.CRASH_DB, check.items, check.anon, now);
        return json({ ok: true, accepted: out.counted }, 202);
    } catch (error) {
        safeLog('error', 'crash.ingest_failed', { error });
        return json({ ok: true, accepted: 0 }, 202);
    }
}

/** 錯誤統計：要營運權杖；依版本回次數最多、影響裝置最多的前 20 種 */
async function handleCrashTop(url: URL, req: Request, env: Env, now: number): Promise<Response> {
    if (!opsTokenOk(env.OPS_TOKEN, req.headers.get('authorization'))) return json({ ok: false, errorCode: 'E790', message: 'unauthorized' }, 401);
    const ver = url.searchParams.get('ver') ?? '';
    if (!/^[A-Za-z0-9._-]{1,32}$/.test(ver) || !env.CRASH_DB) return json({ ok: false, errorCode: 'E100', message: 'ver' }, 400);
    return json({ ok: true, result: await topCrashes(env.CRASH_DB, ver), serverTime: now });
}

async function routeInner(req: Request, env: Env, deps: WorkerDeps): Promise<Response> {
    const now = deps.clock.now();
    const url = new URL(req.url);
    const path = url.pathname.replace(/\/+$/, '') || '/';
    try {
        if (path === '/healthz' && req.method === 'GET') {
            return json({ ok: true, service: SERVICE_NAME, env: env.ENV, serverTime: now });
        }
        if (path.startsWith('/pay/')) return fail('', API_ERRORS.MAINTENANCE, '金流回呼尚未開放', now);
        if (!path.startsWith('/api/v1/')) return json({ ok: false, errorCode: 'E001', message: 'not found' }, 404);
        // 玩家資料匯出的一次性下載（PROG-2-12340）：代碼本身就是憑證，不需權杖
        if (path === EXPORT_DOWNLOAD_ROUTE && req.method === 'GET') return await handleExportDownload(env, url.searchParams.get('t'), now);
        // 嚴重錯誤收件口與統計（PROG-2-12725）：不需玩家權杖；自己吞錯，不影響主服務
        if (path === CRASH_ROUTE && req.method === 'POST') return await handleCrash(req, env, now);
        if (path === CRASH_TOP_ROUTE && req.method === 'GET') return await handleCrashTop(url, req, env, now);
        if (req.method !== 'POST' && !(req.method === 'GET' && (path === '/api/v1/events' || path === '/api/v1/rank/board'))) {
            return json({ ok: false, errorCode: 'E001', message: 'method not allowed' }, 405);
        }
        if (path === '/api/v1/auth/guest' || path === '/api/v1/auth/refresh' || path === '/api/v1/auth/restore') return await handleAuth(path, req, env, deps, now);
        return await handleApi(path, req, env, deps, now);
    } catch (e) {
        // 錯誤回報去敏（TC-SRV-PRIV-04）：日誌只記去敏後的訊息，回應不帶任何細節
        safeLog('error', 'unhandled', { path, error: e });
        return json({ ok: false, errorCode: 'E999', message: '伺服器暫時無法處理，請稍後再試', serverTime: now }, 500);
    }
}

export default {
    fetch(req: Request, env: Env): Promise<Response> {
        return route(req, env);
    },
    scheduled(controller: ScheduledController, env: Env): Promise<void> {
        return runScheduled(controller.cron, env);
    },
} satisfies ExportedHandler<Env>;

/** 每 10 分鐘：補發卡住的購買（SRV-02 第 6.1 節）＋告警檢查（SRV-11 第 4 章）；每日：Voided Purchases 扣回。其他每日維護由 PROG-2-11677、SRV-11、SRV-12 的卡接上 */
export async function runScheduled(cron: string, env: Env, deps: Pick<WorkerDeps, 'googlePlay' | 'clock'> = defaultDeps): Promise<void> {
    const now = deps.clock.now();
    const api = googlePlayApiOf(env, deps);
    if (cron === CRON_REGRANT) {
        if (api) safeLog('info', 'cron', { task: 'iap.regrant', ...(await new GooglePlayService(env, api).regrantPending(now)) });
        // SRV-11 第 4 章告警（PROG-2-12346）：只寫日誌；檢查失敗不影響補發
        try {
            await runAlertChecks(env, now);
        } catch (error) {
            safeLog('error', 'alert.check_failed', { error });
        }
        return;
    }
    safeLog('info', 'cron', { task: 'daily' });
    const closed = await closeEndedSeason(env.HOT, env.DB, now);
    if (closed) safeLog('info', 'cron', { task: 'rank.snapshot', ...closed });
    const purged = await purgeDueAccounts(env, now);
    if (purged.purged > 0) safeLog('info', 'cron', { task: 'account.purge', ...purged });
    const anomalies = await purgeOldAnomalies(env.DB, now);
    if (env.CRASH_DB) {
        try {
            await purgeOldCrashes(env.CRASH_DB, now);
        } catch (error) {
            safeLog('error', 'crash.purge_failed', { error });
        }
    }
    let r2Expired = 0;
    for (const prefix of R2_ARCHIVE_PREFIXES) r2Expired += await sweepR2(env.CONTENT, env.HOT, prefix, now, DEFAULT_RETENTION.archiveDays);
    r2Expired += await sweepR2(env.CONTENT, env.HOT, DO_BACKUP_PREFIX, now, DO_BACKUP_DAYS);
    r2Expired += await sweepR2(env.CONTENT, env.HOT, EXPORT_PREFIX, now, EXPORT_FILE_DAYS);
    if (anomalies > 0 || r2Expired > 0) safeLog('info', 'cron', { task: 'retention', anomalies, r2Expired });
    const retired = await retireConfigVersions(env.DB, now);
    if (retired.length > 0) safeLog('info', 'cron', { task: 'config.retire', retired });
    if (api) safeLog('info', 'cron', { task: 'iap.voided', ...(await new GooglePlayService(env, api).reclaimVoided(now)) });
}

