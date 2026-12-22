// 諸侯口吻短句（純邏輯，不依賴 cc）：依事件種類與君主最突出的個性軸選句，說明「他為什麼這樣做」。
// 句庫在 lord-voice-lines.json；個性取 lord-personality.json 的七軸。同樣輸入一定得到同一句。
import linesData from '../../../resources/data/world-stage/lord-voice-lines.json';
import personalityData from '../../../resources/data/world-stage/lord-personality.json';

export const VOICE_AXES = ['aggression', 'ambition', 'greed', 'honor', 'cunning', 'charm', 'caution'] as const;
export type VoiceAxis = typeof VOICE_AXES[number];

export interface VoiceLine {
    readonly key: string;
    readonly text: string;
}

export interface LordVoiceResult extends VoiceLine {
    readonly nationId: string;
    /** 句庫用的種類（別名已換算） */
    readonly kind: string;
    readonly source: 'dedicated' | 'generic';
    /** 通用句依據的個性軸；專屬句與不分個性句為 null */
    readonly axis: VoiceAxis | null;
}

export interface LordVoiceQuery {
    readonly nationId: string;
    readonly kind: string;
    readonly seed?: number | string;
}

interface LinesFile {
    readonly dedicated: Readonly<Record<string, Readonly<Record<string, VoiceLine>>>>;
    readonly generic: Readonly<Record<string, Readonly<Record<string, VoiceLine>>>>;
}

interface PersonalityFile {
    readonly nations?: Record<string, { personality?: Record<string, number> }>;
    readonly extraLords?: Record<string, { personality?: Record<string, number> }>;
}

/** 軸值達此門檻才算「突出」，才用該軸的通用句；否則用不分個性句 */
export const PROMINENT_AXIS_MIN = 60;

/** 各種事件名稱換成句庫的種類（出兵、攻城、占城都算 war） */
const KIND_ALIAS: Readonly<Record<string, string>> = {
    attack: 'war', campaign: 'war', siege: 'war', occupy: 'war', city_captured: 'war', city_attacked: 'war', general_captured: 'war',
    peace: 'truce',
};

const LINES = linesData as unknown as LinesFile;
const PERSONALITY = personalityData as unknown as PersonalityFile;

/** 句庫支援的種類（含別名）；其他回 null */
export function voiceKindOf(kind: string): string | null {
    const k = KIND_ALIAS[kind] ?? kind;
    return LINES.generic[k] ? k : null;
}

export function voiceKinds(): string[] {
    return Object.keys(LINES.generic);
}

/** 勢力的七軸；查不到回 null */
export function voiceAxesOf(nationId: string): Readonly<Record<string, number>> | null {
    const entry = PERSONALITY.nations?.[nationId] ?? PERSONALITY.extraLords?.[nationId];
    return entry?.personality ?? null;
}

function hashSeed(seed: number | string): number {
    const s = String(seed);
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) {
        h ^= s.charCodeAt(i);
        h = Math.imul(h, 16777619);
    }
    return h >>> 0;
}

/** 依個性軸由高到低（同分照 VOICE_AXES 順序）排出突出的軸 */
function prominentAxes(axes: Readonly<Record<string, number>>): VoiceAxis[] {
    return VOICE_AXES
        .filter((a) => (axes[a] ?? 50) >= PROMINENT_AXIS_MIN)
        .sort((a, b) => (axes[b] ?? 50) - (axes[a] ?? 50) || VOICE_AXES.indexOf(a) - VOICE_AXES.indexOf(b));
}

/**
 * 選一句君主口吻。有專屬句就用專屬句；沒有就看最突出的個性軸，
 * 該種類有那一軸的句子時，在最突出的兩軸間依 seed 挑一句，沒有就用不分個性句。
 * 查無勢力或種類回 null。
 */
export function lordVoiceLine(q: LordVoiceQuery): LordVoiceResult | null {
    const kind = voiceKindOf(q.kind);
    const axes = voiceAxesOf(q.nationId);
    if (!kind || !axes) return null;
    const dedicated = LINES.dedicated[q.nationId]?.[kind];
    if (dedicated) return { ...dedicated, nationId: q.nationId, kind, source: 'dedicated', axis: null };
    const table = LINES.generic[kind];
    const options = prominentAxes(axes).filter((a) => table[a]).slice(0, 2);
    if (options.length > 0) {
        const axis = options[hashSeed(q.seed ?? 0) % options.length];
        return { ...table[axis], nationId: q.nationId, kind, source: 'generic', axis };
    }
    const any = table.any;
    return any ? { ...any, nationId: q.nationId, kind, source: 'generic', axis: null } : null;
}

/** 句庫全部句子（測試與 i18n 對照用） */
export function allVoiceLines(): VoiceLine[] {
    const out: VoiceLine[] = [];
    for (const kinds of Object.values(LINES.dedicated)) for (const line of Object.values(kinds)) out.push(line);
    for (const axes of Object.values(LINES.generic)) for (const line of Object.values(axes)) out.push(line);
    return out;
}
