// @spec-source → 離線遊玩同步網路防弊規格書（PR #5350）第 19 章 強制連線開關；PROG-2-12704
/**
 * ConnectPermit — 離線許可格式與判斷（純函式、零依賴 cc，客戶端與伺服器共用）。
 *
 * 模式三種：offline-ok 可離線、partial 部分系統要連線（列在 systems 裡的才擋）、online-only 全程連線。
 * 範圍四種：全體、指定遊戲版本、指定系統、指定玩家；多條同時成立取最嚴格。
 * 版本號只能變大：舊許可不能蓋回新的。簽章欄第一版留空（使用者 2026-12-23 定：不做 Ed25519）。
 * 許可只放記憶體、不寫存檔（使用者 2026-12-23 定）；沒有許可＝可離線，公開試玩版就是這樣。
 * 真正的把關在伺服器：被強制的玩家，離線紀錄一律不入帳（本模組只管客戶端提示）。
 */
export type ConnectMode = 'offline-ok' | 'partial' | 'online-only';

export type ConnectScope =
    | { readonly kind: 'all' }
    | { readonly kind: 'version'; readonly version: string }
    | { readonly kind: 'system'; readonly system: string }
    | { readonly kind: 'player'; readonly playerId: string };

export interface ConnectRule {
    readonly mode: ConnectMode;
    readonly scope: ConnectScope;
    /** 只對 partial 有意義：要連線的系統 */
    readonly systems?: readonly string[];
}

export interface ConnectPermit {
    readonly ver: number;
    readonly issuedAt: number;
    readonly rules: readonly ConnectRule[];
    /** 第一版留空 */
    readonly sig: string;
}

export interface ConnectContext {
    readonly system: string;
    readonly version: string;
    readonly playerId: string;
}

export const CONNECT_PERMIT_ROUTE = '/api/v1/connect/permit';

export const DEFAULT_CONNECT_PERMIT: ConnectPermit = Object.freeze({ ver: 0, issuedAt: 0, rules: Object.freeze([]) as readonly ConnectRule[], sig: '' });

const MODES: readonly ConnectMode[] = ['offline-ok', 'partial', 'online-only'];
const isText = (v: unknown): v is string => typeof v === 'string' && v.length > 0;

function scopeOf(raw: unknown): ConnectScope | null {
    if (!raw || typeof raw !== 'object') return null;
    const s = raw as Record<string, unknown>;
    if (s.kind === 'all') return { kind: 'all' };
    if (s.kind === 'version' && isText(s.version)) return { kind: 'version', version: s.version };
    if (s.kind === 'system' && isText(s.system)) return { kind: 'system', system: s.system };
    if (s.kind === 'player' && isText(s.playerId)) return { kind: 'player', playerId: s.playerId };
    return null;
}

/** 驗格式；任何一條不合法就整張不收（回 null） */
export function normalizeConnectPermit(raw: unknown): ConnectPermit | null {
    if (!raw || typeof raw !== 'object') return null;
    const p = raw as Record<string, unknown>;
    if (typeof p.ver !== 'number' || !Number.isInteger(p.ver) || p.ver < 0) return null;
    if (typeof p.issuedAt !== 'number' || !Number.isFinite(p.issuedAt)) return null;
    if (!Array.isArray(p.rules)) return null;
    const rules: ConnectRule[] = [];
    for (const r of p.rules) {
        if (!r || typeof r !== 'object') return null;
        const rule = r as Record<string, unknown>;
        if (typeof rule.mode !== 'string' || MODES.indexOf(rule.mode as ConnectMode) < 0) return null;
        const scope = scopeOf(rule.scope);
        if (!scope) return null;
        const systems = Array.isArray(rule.systems) ? rule.systems.filter(isText) : undefined;
        rules.push({ mode: rule.mode as ConnectMode, scope, ...(systems ? { systems } : {}) });
    }
    return { ver: p.ver, issuedAt: p.issuedAt, rules, sig: typeof p.sig === 'string' ? p.sig : '' };
}

/** 版本號只能變大：新許可的 ver 大於目前才換 */
export function acceptConnectPermit(current: ConnectPermit, incoming: ConnectPermit): ConnectPermit {
    return incoming.ver > current.ver ? incoming : current;
}

function scopeMatches(scope: ConnectScope, ctx: ConnectContext): boolean {
    switch (scope.kind) {
        case 'all': return true;
        case 'version': return scope.version === ctx.version;
        case 'system': return scope.system === ctx.system;
        case 'player': return scope.playerId === ctx.playerId;
    }
}

/** 這個系統現在的模式：partial 只對列出的系統算要連線；多條取最嚴格 */
export function connectModeFor(permit: ConnectPermit, ctx: ConnectContext): 'offline-ok' | 'online-only' {
    for (const rule of permit.rules) {
        if (!scopeMatches(rule.scope, ctx)) continue;
        if (rule.mode === 'online-only') return 'online-only';
        if (rule.mode === 'partial' && (rule.systems ?? []).indexOf(ctx.system) >= 0) return 'online-only';
    }
    return 'offline-ok';
}
