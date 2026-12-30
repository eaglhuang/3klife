/**
 * CrashIntake：伺服器嚴重錯誤紀錄收件口（PROG-2-12725；總PM 12/30 08:54，使用者選定錯誤放自己的伺服器）。
 * - POST /api/v1/crash：一次 ≤10 筆、單筆 ≤500 位元組；不需登入，用手機自產的匿名編號限流。
 * - 獨立 D1（CRASH_DB）；同指紋＋版本＋台北日只加次數；90 天自動清；總量到上限只加次數不收新指紋。
 * - 不存 IP、姓名、信箱、存檔內容；訊息與堆疊先遮掉像信箱與長串數字的字樣。
 * - 開關 CRASH_INGEST=on 才收（預設關）；收件口自己吞錯，資料庫壞了也不影響主服務。
 * Unity 對照：像自架的 Crash Reporting 收件端，只收去識別化的錯誤摘要。
 */
export const CRASH_LIMITS = Object.freeze({
    maxItems: 10,
    maxItemBytes: 500,
    msgChars: 120,
    stackLines: 3,
    stackLineChars: 160,
    retentionDays: 90,
    perDevicePerDay: 50,
    capBytes: 300 * 1024 * 1024,
    topN: 20,
});

export const CRASH_OS = ['android', 'ios', 'web', 'other'] as const;
export type CrashOs = (typeof CRASH_OS)[number];

export interface CrashItem {
    fp: string;
    msg: string;
    stack: string[];
    ver: string;
    screen: string;
    os: CrashOs;
    n: number;
}

const FP_RE = /^[A-Za-z0-9_-]{1,64}$/;
const ANON_RE = /^[A-Za-z0-9_-]{16,40}$/;
const VER_RE = /^[A-Za-z0-9._-]{1,32}$/;
const bytesOf = (v: unknown): number => new TextEncoder().encode(JSON.stringify(v)).length;

/** 遮掉像信箱與長串數字（電話、編號）的字樣，再截長度 */
export function scrubCrashText(text: string, max: number): string {
    return text
        .replace(/[^\s@]+@[^\s@]+/g, '[email]')
        .replace(/\d{6,}/g, '#')
        .replace(/[\u0000-\u001f\u007f]/g, ' ')
        .slice(0, max);
}

/** 台北日（UTC+8）YYYY-MM-DD */
export function crashDayOf(now: number): string {
    return new Date(now + 8 * 3600 * 1000).toISOString().slice(0, 10);
}

export type CrashBatchCheck = { ok: true; anon: string; items: CrashItem[] } | { ok: false; reason: string };

export function validateCrashBatch(body: unknown): CrashBatchCheck {
    const b = body as { v?: unknown; anon?: unknown; items?: unknown } | null;
    if (!b || typeof b !== 'object' || b.v !== 1) return { ok: false, reason: 'v' };
    if (typeof b.anon !== 'string' || !ANON_RE.test(b.anon)) return { ok: false, reason: 'anon' };
    if (!Array.isArray(b.items) || b.items.length === 0 || b.items.length > CRASH_LIMITS.maxItems) return { ok: false, reason: 'items' };
    const items: CrashItem[] = [];
    for (const raw of b.items) {
        if (bytesOf(raw) > CRASH_LIMITS.maxItemBytes) return { ok: false, reason: 'size' };
        const r = raw as Record<string, unknown>;
        if (typeof r.fp !== 'string' || !FP_RE.test(r.fp)) return { ok: false, reason: 'fp' };
        if (typeof r.ver !== 'string' || !VER_RE.test(r.ver)) return { ok: false, reason: 'ver' };
        if (typeof r.msg !== 'string' || typeof r.screen !== 'string' || r.screen.length > 64) return { ok: false, reason: 'text' };
        if (!CRASH_OS.includes(r.os as CrashOs)) return { ok: false, reason: 'os' };
        if (!Array.isArray(r.stack) || r.stack.length > CRASH_LIMITS.stackLines || r.stack.some((l) => typeof l !== 'string')) return { ok: false, reason: 'stack' };
        const n = r.n === undefined ? 1 : r.n;
        if (typeof n !== 'number' || !Number.isInteger(n) || n < 1 || n > 1000) return { ok: false, reason: 'n' };
        items.push({
            fp: r.fp, ver: r.ver, os: r.os as CrashOs, n,
            msg: scrubCrashText(r.msg, CRASH_LIMITS.msgChars),
            screen: scrubCrashText(r.screen, 64),
            stack: (r.stack as string[]).map((l) => scrubCrashText(l, CRASH_LIMITS.stackLineChars)),
        });
    }
    return { ok: true, anon: b.anon, items };
}

export interface IngestOptions { capBytes?: number; perDevicePerDay?: number }
export interface IngestResult { counted: number; dropped: number }

/** 寫入一批（已驗過格式）。超過每日額度的部分不寫；總量到上限只加既有指紋的次數 */
export async function ingestCrash(db: D1Database, items: readonly CrashItem[], anon: string, now: number, opts: IngestOptions = {}): Promise<IngestResult> {
    const day = crashDayOf(now);
    const perDay = opts.perDevicePerDay ?? CRASH_LIMITS.perDevicePerDay;
    const cap = opts.capBytes ?? CRASH_LIMITS.capBytes;
    const used = await db.prepare('SELECT n FROM crash_quota WHERE anon = ? AND day = ?').bind(anon, day).first<{ n: number }>();
    const room = Math.max(0, perDay - Number(used?.n ?? 0));
    const take = items.slice(0, room);
    let dropped = items.length - take.length;
    if (take.length === 0) return { counted: 0, dropped };
    const total = await db.prepare('SELECT COALESCE(SUM(bytes), 0) AS b FROM crash_daily').first<{ b: number }>();
    const full = Number(total?.b ?? 0) >= cap;
    const stmts: D1PreparedStatement[] = [];
    let counted = 0;
    for (const it of take) {
        const exists = await db.prepare('SELECT 1 AS x FROM crash_daily WHERE fp = ? AND ver = ? AND day = ?').bind(it.fp, it.ver, day).first();
        if (exists) {
            stmts.push(db.prepare('UPDATE crash_daily SET count = count + ?, last_at = ? WHERE fp = ? AND ver = ? AND day = ?').bind(it.n, now, it.fp, it.ver, day));
        } else if (full) {
            dropped += 1;
            continue;
        } else {
            const stack = it.stack.join('\n');
            const size = bytesOf([it.fp, it.ver, day, it.msg, stack, it.screen, it.os]);
            stmts.push(db.prepare(
                'INSERT INTO crash_daily (fp, ver, day, msg, stack, screen, os, count, bytes, first_at, last_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(fp, ver, day) DO UPDATE SET count = count + excluded.count, last_at = excluded.last_at',
            ).bind(it.fp, it.ver, day, it.msg, stack, it.screen, it.os, it.n, size, now, now));
        }
        stmts.push(db.prepare('INSERT OR IGNORE INTO crash_device (fp, ver, day, anon) VALUES (?, ?, ?, ?)').bind(it.fp, it.ver, day, anon));
        counted += 1;
    }
    stmts.push(db.prepare('INSERT INTO crash_quota (anon, day, n) VALUES (?, ?, ?) ON CONFLICT(anon, day) DO UPDATE SET n = n + excluded.n').bind(anon, day, take.length));
    await db.batch(stmts);
    return { counted, dropped };
}

export interface CrashTopRow { fp: string; msg: string; screen: string; count: number; devices: number }

/** 依版本列出次數最多、影響裝置最多的前 20 種（跨 90 天內的所有日子加總） */
export async function topCrashes(db: D1Database, ver: string, limit: number = CRASH_LIMITS.topN): Promise<{ byCount: CrashTopRow[]; byDevices: CrashTopRow[] }> {
    const base = `SELECT d.fp AS fp, MAX(d.msg) AS msg, MAX(d.screen) AS screen, SUM(d.count) AS count,
        (SELECT COUNT(DISTINCT v.anon) FROM crash_device v WHERE v.fp = d.fp AND v.ver = d.ver) AS devices
        FROM crash_daily d WHERE d.ver = ? GROUP BY d.fp`;
    const n = Math.min(Math.max(1, limit), CRASH_LIMITS.topN);
    const byCount = (await db.prepare(`${base} ORDER BY count DESC, devices DESC LIMIT ?`).bind(ver, n).all<CrashTopRow>()).results;
    const byDevices = (await db.prepare(`${base} ORDER BY devices DESC, count DESC LIMIT ?`).bind(ver, n).all<CrashTopRow>()).results;
    const num = (r: CrashTopRow) => ({ ...r, count: Number(r.count), devices: Number(r.devices) });
    return { byCount: byCount.map(num), byDevices: byDevices.map(num) };
}

/** 每日排程：清掉 90 天前的紀錄 */
export async function purgeOldCrashes(db: D1Database, now: number, days: number = CRASH_LIMITS.retentionDays): Promise<void> {
    const cutoff = crashDayOf(now - days * 24 * 3600 * 1000);
    await db.batch([
        db.prepare('DELETE FROM crash_daily WHERE day < ?').bind(cutoff),
        db.prepare('DELETE FROM crash_device WHERE day < ?').bind(cutoff),
        db.prepare('DELETE FROM crash_quota WHERE day < ?').bind(cutoff),
    ]);
}

export const crashIngestEnabled = (flag: string | undefined): boolean => ['on', 'true', '1'].includes((flag ?? '').trim().toLowerCase());

/** 營運權杖比對（固定時間）；沒設權杖一律拒絕 */
export function opsTokenOk(expected: string | undefined, header: string | null): boolean {
    if (!expected) return false;
    const got = (header ?? '').replace(/^Bearer\s+/i, '');
    if (got.length !== expected.length) return false;
    let diff = 0;
    for (let i = 0; i < got.length; i++) diff |= got.charCodeAt(i) ^ expected.charCodeAt(i);
    return diff === 0;
}
