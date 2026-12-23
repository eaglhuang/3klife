/**
 * LordDeedsCodec — 主公與武將互動明細的字串編解碼（純 TS，不依賴 cc 或客戶端模組；日後可原樣搬到伺服器）。
 *
 * 每位武將一個字串（存檔 lordDeeds[武將id]）：
 *   版本|首筆流水號|基準季|基準分鐘|對象字典|紀錄;紀錄;…
 *   - 版本：目前 1。認不得的版本，或任何一筆壞掉，整串原樣保留（opaque），不解析、不改寫。
 *   - 首筆流水號：這位武將第一筆紀錄的流水號（base36）。其餘紀錄的流水號 = 前一筆 + 前一筆的次數，順序推回，不另存。
 *   - 基準季、基準分鐘：等於第一筆的季與分鐘；之後每筆存與前一筆的差。
 *   - 時間精度到分鐘（atSec 取整除 60）。
 *   - 對象字典：本字串內出現過的對象 id，依字典序排列、各列一次；紀錄用序號指它。沒有對象用 _。
 *   - 跳脫：id 裡的 % | , ; 與整個 id 恰為 _ 時，寫成 %XX。
 *
 * 每筆紀錄（順序固定，零值省略）：
 *   動作一字 + 結果一字 + 對象（字典序號 base36，或 _） + [D季差] + [M分鐘差] + [C次數] + [S停留秒]
 *   D／M 為與前一筆的差（可為負，前面加 -）；C 只在次數大於 1 時出現；S 只在停留大於 0 時出現。
 *   大寫字母是標記，不會跟 base36（小寫）混淆。
 *
 * 代號表只增不改、不重用；認不得的代號原樣保留（解成同樣的字），再編回去還是一樣。
 * 停留：單次上限 STAY_SEC_CAP 秒（只算前景，計時本身另案）。
 */

/** 格式版本。只有格式改變才加；舊版本的解碼分支永遠保留 */
export const LORD_DEED_CODEC_VERSION = 1;

/** 每位武將最多保留幾筆明細；超過丟最舊的 */
export const LORD_DEEDS_PER_GENERAL = 100;

/** 單次停留的上限（秒） */
export const STAY_SEC_CAP = 600;

/** 動作代號（只增不改、不重用） */
export const LORD_ACTION_CODES: Readonly<Record<string, string>> = Object.freeze({
    practice: 'p',
    gift: 'g',
    work: 'w',
    outing: 'o',
    academy: 'a',
    carry: 'y',
    order: 'd',
    comfort: 'f',
    battle: 'b',
    duel: 'u',
    task: 'k',
    promoted: 'm',
    praised: 'r',
    scolded: 's',
    passedOver: 'x',
    equip: 'e',
    payroll: 'l',
});

/** 結果代號（只增不改、不重用）；沒有結果是 _ */
export const LORD_RESULT_CODES: Readonly<Record<string, string>> = Object.freeze({
    success: 'y',
    fail: 'n',
    refused: 'r',
    even: 'e',
});

const NONE = '_';
const ACTION_NAMES: Readonly<Record<string, string>> = Object.freeze(Object.fromEntries(Object.entries(LORD_ACTION_CODES).map(([k, v]) => [v, k])));
const RESULT_NAMES: Readonly<Record<string, string>> = Object.freeze(Object.fromEntries(Object.entries(LORD_RESULT_CODES).map(([k, v]) => [v, k])));

export interface LordDeedRecord {
    /** 動作名稱；認不得的代號原樣 */
    kind: string;
    /** 對象 id；沒有是空字串 */
    target: string;
    /** 結果名稱；沒有是空字串；認不得的代號原樣 */
    result: string;
    season: number;
    /** 分鐘（atSec 整除 60） */
    minute: number;
    /** 次數（合併後的事件數，至少 1） */
    count: number;
    /** 停留秒數（已套上限，累計） */
    stay: number;
    /** 流水號（由首筆流水號順序推回） */
    seq: number;
}

export interface DecodedLordDeeds {
    /** 整串是否認得；false 表示 opaque，不可改寫 */
    readable: boolean;
    /** 版本碼（認不得時是讀到的值） */
    version: number;
    firstSeq: number;
    records: LordDeedRecord[];
    /** 不認得時原樣保留的字串 */
    opaque?: string;
}

function escapeId(id: string): string {
    if (id === NONE) return '%5F';
    return id.replace(/%/g, '%25').replace(/\|/g, '%7C').replace(/,/g, '%2C').replace(/;/g, '%3B');
}

function unescapeId(raw: string): string {
    return raw.replace(/%3B/g, ';').replace(/%2C/g, ',').replace(/%7C/g, '|').replace(/%5F/g, NONE).replace(/%25/g, '%');
}

const INT36 = /^-?[0-9a-z]+$/;
const UINT36 = /^[0-9a-z]+$/;
const RECORD = /^(.)(.)([0-9a-z]+|_)((?:[DMCS]-?[0-9a-z]+)*)$/;
const MARK = /([DMCS])(-?[0-9a-z]+)/g;

function toBase36(n: number): string {
    return n < 0 ? `-${(-n).toString(36)}` : n.toString(36);
}

function fromBase36(raw: string): number | null {
    if (!INT36.test(raw)) return null;
    const n = parseInt(raw, 36);
    return Number.isFinite(n) ? n : null;
}

/** 把一位武將的紀錄編成字串；records 為空時回傳空字串（呼叫端應刪掉該欄） */
export function encodeLordDeeds(firstSeq: number, records: readonly LordDeedRecord[]): string {
    if (records.length === 0) return '';
    const dict = [...new Set(records.map((r) => r.target).filter((t) => t !== ''))].sort();
    const index = new Map(dict.map((t, i) => [t, i]));
    const base = records[0];
    let prevSeason = base.season;
    let prevMinute = base.minute;
    const body = records.map((r) => {
        const action = LORD_ACTION_CODES[r.kind] ?? r.kind;
        const result = r.result === '' ? NONE : (LORD_RESULT_CODES[r.result] ?? r.result);
        const target = r.target === '' ? NONE : toBase36(index.get(r.target)!);
        let s = `${action}${result}${target}`;
        const dSeason = r.season - prevSeason;
        const dMinute = r.minute - prevMinute;
        if (dSeason !== 0) s += `D${toBase36(dSeason)}`;
        if (dMinute !== 0) s += `M${toBase36(dMinute)}`;
        if (r.count > 1) s += `C${toBase36(r.count)}`;
        if (r.stay > 0) s += `S${toBase36(r.stay)}`;
        prevSeason = r.season;
        prevMinute = r.minute;
        return s;
    });
    const dictText = dict.map(escapeId).join(',');
    return [String(LORD_DEED_CODEC_VERSION), toBase36(firstSeq), toBase36(base.season), toBase36(base.minute), dictText, body.join(';')].join('|');
}

/** 解回紀錄。從不丟例外；任何一筆壞掉或版本不認得，整串 opaque（readable=false） */
export function decodeLordDeeds(raw: unknown): DecodedLordDeeds {
    const opaque = (version: number): DecodedLordDeeds => ({ readable: false, version, firstSeq: 0, records: [], opaque: typeof raw === 'string' ? raw : '' });
    if (typeof raw !== 'string' || raw === '') return { readable: true, version: LORD_DEED_CODEC_VERSION, firstSeq: 0, records: [] };
    const parts = raw.split('|');
    const version = Number(parts[0]);
    if (version !== LORD_DEED_CODEC_VERSION || parts.length !== 6) return opaque(version);
    const firstSeq = fromBase36(parts[1]);
    const baseSeason = fromBase36(parts[2]);
    const baseMinute = fromBase36(parts[3]);
    if (firstSeq === null || baseSeason === null || baseMinute === null || firstSeq < 0) return opaque(version);
    const dict = parts[4] === '' ? [] : parts[4].split(',').map(unescapeId);
    const rawRecords = parts[5] === '' ? [] : parts[5].split(';');
    const records: LordDeedRecord[] = [];
    let season = baseSeason;
    let minute = baseMinute;
    let seq = firstSeq;
    for (const text of rawRecords) {
        const m = RECORD.exec(text);
        if (!m) return opaque(version);
        let target = '';
        if (m[3] !== NONE) {
            if (!UINT36.test(m[3])) return opaque(version);
            const idx = parseInt(m[3], 36);
            if (idx >= dict.length) return opaque(version);
            target = dict[idx];
        }
        let dSeason = 0;
        let dMinute = 0;
        let count = 1;
        let stay = 0;
        const seen = new Set<string>();
        for (const mark of m[4].matchAll(MARK)) {
            if (seen.has(mark[1])) return opaque(version);
            seen.add(mark[1]);
            const n = fromBase36(mark[2]);
            if (n === null) return opaque(version);
            if (mark[1] === 'D') dSeason = n;
            else if (mark[1] === 'M') dMinute = n;
            else if (mark[1] === 'C') { if (n < 1) return opaque(version); count = n; }
            else { if (n < 0) return opaque(version); stay = n; }
        }
        season += dSeason;
        minute += dMinute;
        records.push({
            kind: ACTION_NAMES[m[1]] ?? m[1],
            target,
            result: m[2] === NONE ? '' : (RESULT_NAMES[m[2]] ?? m[2]),
            season,
            minute,
            count,
            stay,
            seq,
        });
        seq += count;
    }
    return { readable: true, version, firstSeq, records };
}

/** 存檔讀入時整理：只留字串值；空字串丟掉 */
export function normalizeLordDeedMap(raw: unknown): Record<string, string> | undefined {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
    const out: Record<string, string> = {};
    for (const [id, value] of Object.entries(raw as Record<string, unknown>)) {
        if (typeof value === 'string' && value !== '') out[id] = value;
    }
    return Object.keys(out).length > 0 ? out : undefined;
}
