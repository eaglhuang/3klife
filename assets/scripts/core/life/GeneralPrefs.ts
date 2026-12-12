/**
 * GeneralPrefs.ts — 武將喜好表讀取（純邏輯，不依賴 cc）
 *
 * 資料來源：resources/data/general-prefs.json（送禮、請喝茶、作息共用）。
 * 職責：驗證表格格式（tag_* 與場景 id 的對照由呼叫端傳入）、依武將 id 讀取喜好。
 * 不負責：送禮好感計算（GiftAffection.ts）、台詞挑選（GiftReactionService.ts）、作息排程（LifeSceneChooser.ts）。
 *
 * chronotype：early 早起／night 夜貓／normal 一般。
 */

export type GeneralChronotype = 'early' | 'night' | 'normal';

export const GENERAL_CHRONOTYPES: readonly GeneralChronotype[] = ['early', 'night', 'normal'];

export interface GeneralPrefs {
    /** 喜歡的禮物標籤（2～3 個，tag_*） */
    likes: string[];
    /** 討厭的禮物標籤（恰 1 個，tag_*，不可與 likes 重複） */
    dislikes: string[];
    /** 喜歡的場所（1～2 個，life-scenes.json 的場景 id） */
    places: string[];
    chronotype: GeneralChronotype;
}

export type GeneralPrefsTable = Record<string, GeneralPrefs>;

export interface GeneralPrefsRefs {
    /** 允許的禮物標籤集合 */
    giftTags: ReadonlySet<string>;
    /** 允許的場景 id 集合 */
    sceneIds: ReadonlySet<string>;
}

const TAG_RE = /^tag_[a-z_]+$/;

/** 驗證原始 JSON 並回傳強型別表；格式錯誤直接丟錯（資料有誤要早點發現）。 */
export function parseGeneralPrefs(raw: unknown, refs: GeneralPrefsRefs): GeneralPrefsTable {
    const root = (raw && typeof raw === 'object' ? raw : null) as { generals?: unknown } | null;
    const generals = root?.generals;
    if (!generals || typeof generals !== 'object') throw new Error('general-prefs：缺少 generals 物件');
    const out: GeneralPrefsTable = {};
    for (const [id, value] of Object.entries(generals as Record<string, unknown>)) {
        out[id] = parseOne(id, value, refs);
    }
    return out;
}

function parseOne(id: string, value: unknown, refs: GeneralPrefsRefs): GeneralPrefs {
    const g = (value && typeof value === 'object' ? value : {}) as Partial<Record<keyof GeneralPrefs, unknown>>;
    const likes = strList(id, 'likes', g.likes);
    const dislikes = strList(id, 'dislikes', g.dislikes);
    const places = strList(id, 'places', g.places);
    if (likes.length < 2 || likes.length > 3) throw new Error(`general-prefs：${id} likes 需 2～3 個`);
    if (dislikes.length !== 1) throw new Error(`general-prefs：${id} dislikes 需恰 1 個`);
    if (places.length < 1 || places.length > 2) throw new Error(`general-prefs：${id} places 需 1～2 個`);
    for (const t of [...likes, ...dislikes]) {
        if (!TAG_RE.test(t)) throw new Error(`general-prefs：${id} 標籤格式錯誤：${t}`);
        if (!refs.giftTags.has(t)) throw new Error(`general-prefs：${id} 未知禮物標籤：${t}`);
    }
    if (dislikes.some((t) => likes.includes(t))) throw new Error(`general-prefs：${id} 喜歡與討厭重複`);
    for (const s of places) {
        if (!refs.sceneIds.has(s)) throw new Error(`general-prefs：${id} 未知場景：${s}`);
    }
    if (!GENERAL_CHRONOTYPES.includes(g.chronotype as GeneralChronotype)) {
        throw new Error(`general-prefs：${id} chronotype 不合法：${String(g.chronotype)}`);
    }
    return { likes, dislikes, places, chronotype: g.chronotype as GeneralChronotype };
}

function strList(id: string, key: string, value: unknown): string[] {
    if (!Array.isArray(value) || !value.every((v) => typeof v === 'string')) {
        throw new Error(`general-prefs：${id} ${key} 必須為字串陣列`);
    }
    return [...value] as string[];
}

/** 依武將 id 讀取喜好；查無資料回傳 null（呼叫端自行決定退回預設）。 */
export function getGeneralPrefs(table: GeneralPrefsTable, generalId: string): GeneralPrefs | null {
    return Object.prototype.hasOwnProperty.call(table, generalId) ? table[generalId] : null;
}
