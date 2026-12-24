/**
 * LifeProfileCodec — 武將人生檔案（養成層＋遭遇層）的短字串編解碼（純 TS，不依賴 cc）。
 *
 * 每位武將一個字串（存檔 lifeProfile.p[武將id]）：
 *   版本|等級|傾向差|職業|常去地點|拿手技能|關係,關係|大事,大事
 *   - 等級：f 細、m 中、c 粗。
 *   - 傾向差：只寫非零項，大寫字母 A～H 代表八種傾向（順序見 LIFE_TRAITS），後接 36 進位數值。
 *   - 地點：代號表索引*次數；代號表沒有的地點（一定含 _）原樣寫。
 *   - 關係：對象編號(共用字典 lordDict) + 種類 + 強度 + 原因 + 季序。
 *   - 大事：類別 + 季序 + [.對象編號]。
 * 天生層不存。代號表只增不改、不重用；任一段壞掉整串視為讀不懂（呼叫端原樣保留）。
 * 例外：格式正確但類別代號不認得的大事（新版寫的）只略過那一筆，原片段留在 unknownEvents，寫回時照抄。
 */
export const LIFE_PROFILE_CODEC_VERSION = 1;

export const LIFE_TRAITS = ['work', 'martial', 'study', 'social', 'fun', 'family', 'adventure', 'rest'] as const;
export type LifeTrait = (typeof LIFE_TRAITS)[number];
export type TraitVector = Record<LifeTrait, number>;
export const TRAIT_DELTA_LIMIT = 50;

export type LifeTier = 'fine' | 'mid' | 'coarse';
const TIER_CODES: Readonly<Record<LifeTier, string>> = { fine: 'f', mid: 'm', coarse: 'c' };

/** 關係種類：結義、結親、師徒、恩、仇、常在一起 */
export const LIFE_RELATION_CODES = { sworn: 'S', married: 'M', mentor: 'T', gratitude: 'G', grudge: 'E', companion: 'C' } as const;
export type LifeRelationKind = keyof typeof LIFE_RELATION_CODES;

/** 原因：父母被殺 P、子女被殺 Q、配偶被殺 R、結義被殺 O（以上四種不化解不淡）、手足 B、宗族 L、好友 F、繼承 I、宿怨 H（史實上的不和，事情沒在本存檔發生）、一般 N */
export const LIFE_CAUSES = ['P', 'Q', 'R', 'O', 'B', 'L', 'F', 'I', 'H', 'N'] as const;
export type LifeCause = (typeof LIFE_CAUSES)[number];

export const LIFE_EVENT_CODES = {
    kinDeath: 'K', defeat: 'D', bigWin: 'W', sworn: 'O', married: 'M', childBorn: 'B',
    captured: 'C', promoted: 'P', betrayal: 'X', punished: 'N', rewarded: 'R', threshold: 'G',
    worked: 'J', workGreat: 'U', quarrel: 'Q', reconcile: 'H',
    beautyFirst: 'F', beautyPlace: 'L',
} as const;
export type LifeEventType = keyof typeof LIFE_EVENT_CODES;

/** 地點代號表（只增不改、不重排） */
export const LIFE_PLACE_CODES: readonly string[] = [
    'mil_barracks', 'mil_arena', 'mil_range', 'mil_city', 'mil_granary',
    'gov_office', 'gov_strategy', 'gov_library', 'gov_hall', 'gov_stable', 'gov_vault',
    'mkt_tavern', 'mkt_teahouse', 'mkt_inn', 'mkt_street', 'mkt_smithy', 'mkt_tailor', 'mkt_bookshop', 'mkt_pharmacy',
    'mkt_grocery', 'mkt_clinic', 'mkt_theater', 'mkt_guild', 'mkt_pawn', 'mkt_carpenter', 'mkt_bath',
    'edu_temple', 'out_bamboo', 'home_lord_mansion',
];

export interface LifeRelation {
    target: string;
    kind: LifeRelationKind;
    /** −100～100 */
    strength: number;
    cause: LifeCause;
    season: number;
    /** 已縮成一行：強度、原因、季節不再保存 */
    brief?: boolean;
}

export interface LifeEvent {
    type: LifeEventType;
    season: number;
    /** 相關對象 id；沒有是空字串 */
    target: string;
}

export interface LifeProfile {
    tier: LifeTier;
    /** 與天生值的差 */
    traits: Partial<TraitVector>;
    job: string;
    places: Array<{ id: string; count: number }>;
    skills: string[];
    relations: LifeRelation[];
    events: LifeEvent[];
    /** 不認得類別的大事原片段（只在記憶體；寫回時併回大事段）。沒有就不帶 */
    unknownEvents?: string[];
}

/** 縮成一行的關係讀回時的概略強度（都低於好友與深仇門檻） */
export const LIFE_BRIEF_STRENGTH: Readonly<Record<LifeRelationKind, number>> = Object.freeze({ sworn: 80, married: 80, mentor: 30, gratitude: 30, grudge: -30, companion: 30 });

export function emptyLifeProfile(tier: LifeTier = 'coarse'): LifeProfile {
    return { tier, traits: {}, job: '', places: [], skills: [], relations: [], events: [] };
}

const invert = <K extends string>(m: Readonly<Record<K, string>>): Record<string, K> => {
    const out: Record<string, K> = {};
    for (const k of Object.keys(m) as K[]) out[m[k]] = k;
    return out;
};
const TIER_NAMES = invert(TIER_CODES);
const RELATION_NAMES = invert<LifeRelationKind>(LIFE_RELATION_CODES);
const EVENT_NAMES = invert<LifeEventType>(LIFE_EVENT_CODES);

/** 半進位取整（determinism 檢查禁用 Math.round，見 tools_node/check-battle-determinism.js） */
const roundHalfUp = (v: number): number => Math.floor(v + 0.5);

const b36 = (n: number): string => roundHalfUp(n).toString(36);
/** 文字欄位不可含分隔字元 */
const clean = (s: string): string => s.replace(/[|,;*]/g, '');

/** 大事片段的季序（只認已通過大事格式的片段） */
const seasonOf = (item: string): number => parseInt(item.slice(1).split('.')[0], 36);

/** 未知片段依季序併回大事段（同季排在認得的後面） */
function mergeEvents(known: Array<{ season: number; text: string }>, unknown: readonly string[]): string {
    const out = known.slice();
    for (const text of unknown) {
        const season = seasonOf(text);
        const at = out.findIndex((x) => x.season > season);
        out.splice(at < 0 ? out.length : at, 0, { season, text });
    }
    return out.map((x) => x.text).join(',');
}

/** 編碼。關係與大事的對象必須已在字典內（否則丟錯） */
export function encodeLifeProfile(p: LifeProfile, dictIds: readonly string[]): string {
    const index = new Map(dictIds.map((id, i) => [id, i]));
    const ref = (id: string): string => {
        const i = index.get(id);
        if (i === undefined) throw new Error(`lifeProfile: target not in dict: ${id}`);
        return b36(i);
    };
    const traits = LIFE_TRAITS.map((t, i) => {
        const v = roundHalfUp(p.traits[t] ?? 0);
        return v === 0 ? '' : `${String.fromCharCode(65 + i)}${b36(v)}`;
    }).join('');
    const places = p.places.map((x) => {
        const code = LIFE_PLACE_CODES.indexOf(x.id);
        return `${code >= 0 ? b36(code) : clean(x.id)}*${b36(x.count)}`;
    }).join(',');
    // 容量壓縮過的淡關係只留「對象＋類型」
    const relations = p.relations.map((r) => `${ref(r.target)}${LIFE_RELATION_CODES[r.kind]}${r.brief ? '' : `${b36(r.strength)}${r.cause}${b36(r.season)}`}`).join(',');
    const events = mergeEvents(p.events.map((e) => ({ season: e.season, text: `${LIFE_EVENT_CODES[e.type]}${b36(e.season)}${e.target ? `.${ref(e.target)}` : ''}` })), p.unknownEvents ?? []);
    return [String(LIFE_PROFILE_CODEC_VERSION), TIER_CODES[p.tier], traits, clean(p.job), places, p.skills.map(clean).join(','), relations, events].join('|');
}

/** 解碼。從不丟例外；讀不懂回 null */
export function decodeLifeProfile(raw: unknown, dictIds: readonly string[]): LifeProfile | null {
    if (typeof raw !== 'string') return null;
    const parts = raw.split('|');
    if (parts.length !== 8 || parts[0] !== String(LIFE_PROFILE_CODEC_VERSION)) return null;
    const tier = TIER_NAMES[parts[1]];
    if (!tier || !/^([A-H]-?[0-9a-z]+)*$/.test(parts[2])) return null;
    const out = emptyLifeProfile(tier);
    const traitRe = /([A-H])(-?[0-9a-z]+)/g;
    for (let m = traitRe.exec(parts[2]); m; m = traitRe.exec(parts[2])) out.traits[LIFE_TRAITS[m[1].charCodeAt(0) - 65]] = parseInt(m[2], 36);
    out.job = parts[3];
    const list = (s: string): string[] => (s === '' ? [] : s.split(','));
    for (const item of list(parts[4])) {
        const at = item.lastIndexOf('*');
        if (at <= 0) return null;
        const head = item.slice(0, at);
        const id = head.includes('_') ? head : LIFE_PLACE_CODES[parseInt(head, 36)];
        const count = parseInt(item.slice(at + 1), 36);
        if (!id || !Number.isFinite(count)) return null;
        out.places.push({ id, count });
    }
    out.skills = list(parts[5]);
    for (const item of list(parts[6])) {
        const short = /^([0-9a-z]+)([A-Z])$/.exec(item);
        if (short) {
            const who = dictIds[parseInt(short[1], 36)];
            const what = RELATION_NAMES[short[2]];
            if (who === undefined || !what) return null;
            out.relations.push({ target: who, kind: what, strength: LIFE_BRIEF_STRENGTH[what], cause: 'N', season: 0, brief: true });
            continue;
        }
        const m = /^([0-9a-z]+)([A-Z])(-?[0-9a-z]+)([A-Z])([0-9a-z]+)$/.exec(item);
        if (!m) return null;
        const target = dictIds[parseInt(m[1], 36)];
        const kind = RELATION_NAMES[m[2]];
        const cause = m[4] as LifeCause;
        if (target === undefined || !kind || !LIFE_CAUSES.includes(cause)) return null;
        out.relations.push({ target, kind, strength: parseInt(m[3], 36), cause, season: parseInt(m[5], 36) });
    }
    for (const item of list(parts[7])) {
        const m = /^([A-Z])([0-9a-z]+)(?:\.([0-9a-z]+))?$/.exec(item);
        if (!m) return null;
        const type = EVENT_NAMES[m[1]];
        const target = m[3] === undefined ? '' : dictIds[parseInt(m[3], 36)];
        if (!type) {
            // 對象編號超出字典的未知片段不留：日後字典增長會指到別人
            if (target !== undefined) (out.unknownEvents || (out.unknownEvents = [])).push(item);
            continue;
        }
        if (target === undefined) return null;
        out.events.push({ type, season: parseInt(m[2], 36), target });
    }
    return out;
}
