// @spec-source → 使用者裁定 2026-10-25（頭像要能隨立繪迭代、立繪走標準路徑）；PROG-2-1107
/**
 * GeneralArtPaths — 武將立繪／頭像的資源路徑規則（純邏輯，不依賴 cc）
 *
 * 路徑樣板的唯一來源是 data/general-art-paths.json；開機載入後呼叫 configureGeneralArtPaths。
 * 這裡的預設值只在 JSON 還沒載入時墊底，內容與 JSON 相同（測試會比對）。
 */

/** 全遊戲可讀取的武將圖種類：全身、戰鬥立繪、半身、頭像、Q 版全身、Q 頭、學生造型。 */
export type GeneralArtKind = 'full' | 'battle' | 'bust' | 'avatar' | 'chibi' | 'qhead' | 'student';

export const GENERAL_ART_KINDS: readonly GeneralArtKind[] = ['full', 'battle', 'bust', 'avatar', 'chibi', 'qhead', 'student'];

export const GENERAL_ART_MANIFEST_JSON = 'data/general-art-manifest';

/** 有哪些正式圖（tools_node/build-general-art-manifest.js 掃資料夾產生）；值是檔名用的武將 id（底線形式）。 */
export interface GeneralArtManifest {
    kinds: Partial<Record<GeneralArtKind, readonly string[]>>;
}

export interface GeneralArtPathConfig {
    portrait: readonly string[];
    battle: readonly string[];
    /** 半身像（劇情／演出用；每位武將都會有，缺圖時呼叫端退回立繪） */
    bust: readonly string[];
    avatar: readonly string[];
    chibi: readonly string[];
    qhead: readonly string[];
    student: readonly string[];
    avatarPlaceholder: string;
    /** 舊 id → 名冊 id（PROG-2-2246）：同一人舊檔名已刪，支援卡等舊 id 改讀新圖 */
    aliases: Readonly<Record<string, string>>;
}

export const GENERAL_ART_PATHS_JSON = 'data/general-art-paths';
/** 孩子三個樣子的圖（檔名規則見 ChildLook） */
export const CHILD_LOOK_DIR = 'sprites/generals/child-look';

const DEFAULT_CONFIG: GeneralArtPathConfig = {
    portrait: ['sprites/generals/{file}_portrait'],
    battle: ['sprites/generals/{file}_battle'],
    bust: ['sprites/generals/bust/{file}_bust'],
    avatar: ['sprites/generals/avatars/{file}_avatar', 'sprites/ui_avatars/cropped/{file}_avatar'],
    chibi: ['sprites/generals/chibi/{file}_chibi'],
    qhead: ['sprites/generals/qhead/{file}_qhead'],
    student: ['sprites/generals/students/{file}_student'],
    avatarPlaceholder: 'sprites/ui_avatars/unknown_avatar_{gender}',
    aliases: { 'huang-yueying': 'huang-yue-ying', 'cai-wenji': 'cai-yan', 'zhen-mi': 'zhen-ji' },
};

let _config: GeneralArtPathConfig = DEFAULT_CONFIG;

export function defaultGeneralArtPaths(): GeneralArtPathConfig {
    return DEFAULT_CONFIG;
}

/** 以 JSON 內容覆蓋路徑規則；欄位缺漏時保留預設。 */
export function configureGeneralArtPaths(raw: Partial<GeneralArtPathConfig> | null | undefined): void {
    if (!raw) return;
    _config = {
        portrait: Array.isArray(raw.portrait) && raw.portrait.length ? raw.portrait : DEFAULT_CONFIG.portrait,
        battle: Array.isArray(raw.battle) && raw.battle.length ? raw.battle : DEFAULT_CONFIG.battle,
        bust: Array.isArray(raw.bust) && raw.bust.length ? raw.bust : DEFAULT_CONFIG.bust,
        avatar: Array.isArray(raw.avatar) && raw.avatar.length ? raw.avatar : DEFAULT_CONFIG.avatar,
        chibi: Array.isArray(raw.chibi) && raw.chibi.length ? raw.chibi : DEFAULT_CONFIG.chibi,
        qhead: Array.isArray(raw.qhead) && raw.qhead.length ? raw.qhead : DEFAULT_CONFIG.qhead,
        student: Array.isArray(raw.student) && raw.student.length ? raw.student : DEFAULT_CONFIG.student,
        avatarPlaceholder: typeof raw.avatarPlaceholder === 'string' ? raw.avatarPlaceholder : DEFAULT_CONFIG.avatarPlaceholder,
        aliases: raw.aliases && typeof raw.aliases === 'object' ? raw.aliases : DEFAULT_CONFIG.aliases,
    };
}

export function resetGeneralArtPaths(): void {
    _config = DEFAULT_CONFIG;
}

/** 'portraits/generals/cao-cao'（portraitKey）或 'cao-cao' → 'cao-cao' */
export function generalIdFromKey(idOrPortraitKey: string): string {
    const parts = idOrPortraitKey.split('/');
    const id = parts[parts.length - 1];
    return _config.aliases[id] ?? id;
}

function fill(template: string, generalId: string): string {
    return template.replace(/\{file\}/g, generalId.replace(/-/g, '_')).replace(/\{id\}/g, generalId);
}

/** 立繪候選路徑（依序嘗試）。可傳武將 id 或 portraitKey。 */
export function portraitCandidates(idOrPortraitKey: string): string[] {
    const id = generalIdFromKey(idOrPortraitKey);
    return _config.portrait.map((t) => fill(t, id));
}

/**
 * 立繪的縮小版路徑（標題與載入畫面用；tools_node/build-lite-art.js 產生）。不是立繪路徑就回 null。
 * 縮小版可能不存在：呼叫端要先查有沒有，沒有就用原圖。
 */
export function liteArtPath(path: string): string | null {
    const slash = path.lastIndexOf('/');
    if (slash < 0 || !path.endsWith('_portrait')) return null;
    return `${path.slice(0, slash)}/lite/${path.slice(slash + 1)}_lite`;
}

/**
 * 縮小版在包裡才讀（不在就不發請求）；不在、讀不到或丟例外回 null，由呼叫端讀原圖。
 */
export async function loadLiteArt<T>(path: string, exists: (lite: string) => boolean, load: (lite: string) => Promise<T | null>): Promise<T | null> {
    const lite = liteArtPath(path);
    if (!lite) return null;
    try {
        return exists(lite) ? await load(lite) : null;
    } catch {
        return null;
    }
}

/** 主要立繪路徑（同步場合用，例如 view model）。 */
/** 戰鬥中載入的大圖（立繪、半身像）用的資源標籤；BattleScene 離場時 releaseByTag 一次還掉自己借的。 */
export const BATTLE_ART_TAG = 'battle-art';

export function portraitPathOf(idOrPortraitKey: string): string {
    return portraitCandidates(idOrPortraitKey)[0];
}

/** 半身像候選路徑（依序嘗試）；沒有半身像時由呼叫端退回立繪。 */
export function bustCandidates(idOrPortraitKey: string): string[] {
    const id = generalIdFromKey(idOrPortraitKey);
    return _config.bust.map((t) => fill(t, id));
}

/** 戰鬥立繪候選路徑（依序嘗試）；沒有戰鬥版時由呼叫端退回站姿。 */
export function battleCandidates(idOrPortraitKey: string): string[] {
    const id = generalIdFromKey(idOrPortraitKey);
    return _config.battle.map((t) => fill(t, id));
}

/** 某一種武將圖的候選路徑（依序嘗試）。 */
export function generalArtCandidates(idOrPortraitKey: string, kind: GeneralArtKind): string[] {
    const id = generalIdFromKey(idOrPortraitKey);
    const templates = kind === 'full' ? _config.portrait : _config[kind];
    return templates.map((t) => fill(t, id));
}

/** 清單裡有沒有這位武將的這一種正式圖。 */
export function manifestHasArt(manifest: GeneralArtManifest, idOrPortraitKey: string, kind: GeneralArtKind): boolean {
    const stem = generalIdFromKey(idOrPortraitKey).replace(/-/g, '_');
    return manifest.kinds[kind]?.includes(stem) ?? false;
}

/** 依序嘗試候選資源路徑，回傳第一個成功載入的資源。 */
export async function loadFirstAvailableArtCandidate<T>(paths: readonly string[], load: (path: string) => Promise<T | null>): Promise<T | null> {
    for (const path of paths) {
        try {
            const value = await load(path);
            if (value) return value;
        } catch {
            // 單一路徑載入失敗時，繼續嘗試下一個候選。
        }
    }
    return null;
}

/** 頭像候選路徑：正式頭像 → 自動裁切頭像；全部失敗時由呼叫端用 avatarPlaceholder。 */
export function avatarCandidates(idOrPortraitKey: string): string[] {
    const id = generalIdFromKey(idOrPortraitKey);
    return _config.avatar.map((t) => fill(t, id));
}

/** 依序查各來源，第一個有值的性別為準；查詢丟例外視同查不到（服務還沒就緒時不擋頭像）。 */
export function firstKnownGender(sources: ReadonlyArray<() => string | null | undefined>): string | undefined {
    for (const source of sources) {
        try {
            const gender = source();
            if (gender) return gender;
        } catch {
            // 換下一個來源
        }
    }
    return undefined;
}

/** 性別欄位是不是女性（名冊用「女」，部分資料用 f／F／female） */
export function isFemaleGender(gender?: string | null): boolean {
    const g = (gender ?? '').toLowerCase();
    return g === '女' || g === 'f' || g === 'female';
}

/**
 * 女將缺圖時的全身替身候選：本人 Q 版 → 戰鬥立繪 → 立繪 → 頭像 → 女版未知頭像。
 * 沒有女版戰場人偶，絕不用 generic_chibi（蓄鬚男將）。
 */
export function femaleStandInCandidates(idOrPortraitKey: string): string[] {
    return [
        ...generalArtCandidates(idOrPortraitKey, 'chibi'),
        ...battleCandidates(idOrPortraitKey),
        ...portraitCandidates(idOrPortraitKey),
        ...avatarCandidates(idOrPortraitKey),
        avatarPlaceholderPath('女'),
    ];
}

/** 未知頭像：依性別挑男女版；沒有性別資料一律用男版。 */
export function avatarPlaceholderPath(gender?: string | null): string {
    const g = isFemaleGender(gender) ? 'f' : 'm';
    return _config.avatarPlaceholder.replace(/\{gender\}/g, g);
}

export interface PortraitResourceTarget {
    id: string;
    gender?: string | null;
    fatherId?: string | null;
    motherId?: string | null;
    portraitKey?: string | null;
}

/**
 * 解析武將詳情立繪主路徑與備援清單：
 * 動態子嗣（child_*）若無專屬 portraitKey，直接依性別退回同性別親代或預設名將，
 * 避免請求不存在的 child_*_portrait 造成資源錯誤與空白立繪。
 */
export function resolveGeneralPortraitResources(target: PortraitResourceTarget): {
    primary: string;
    fallbacks: string[];
} {
    const isFemale = isFemaleGender(target.gender);
    const defaultId = isFemale ? 'da-qiao' : 'zhang-fei';
    const candidateIds: string[] = [];

    const pushCandidateId = (raw?: string | null): void => {
        const trimmed = raw?.trim();
        if (!trimmed) return;
        const normalized = generalIdFromKey(trimmed);
        if (!candidateIds.includes(normalized)) candidateIds.push(normalized);
    };

    const isChildWithoutCustomArt = target.id.startsWith('child_') && !target.portraitKey?.trim();
    if (target.portraitKey?.trim()) {
        pushCandidateId(target.portraitKey);
    } else if (!isChildWithoutCustomArt) {
        pushCandidateId(target.id);
    }

    // 女性：本人 Q 版排在借別人的圖之前；只借母親，不借父親的臉
    const ownCount = candidateIds.length;
    if (isFemale) {
        if (target.motherId && !target.motherId.startsWith('child_')) pushCandidateId(target.motherId);
    } else {
        if (target.fatherId && !target.fatherId.startsWith('child_')) pushCandidateId(target.fatherId);
        if (target.motherId && !target.motherId.startsWith('child_')) pushCandidateId(target.motherId);
    }
    pushCandidateId(defaultId);

    const paths = candidateIds.map((id) => portraitPathOf(id));
    if (isFemale && ownCount > 0) paths.splice(ownCount, 0, ...generalArtCandidates(candidateIds[0], 'chibi'));
    return {
        primary: paths[0],
        fallbacks: paths.slice(1),
    };
}
