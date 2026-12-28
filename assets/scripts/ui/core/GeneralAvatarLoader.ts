// @spec-source → PROG-2-1107（武將小人頭；路徑規則見 data/general-art-paths.json）
/**
 * GeneralAvatarLoader — 依 GeneralArtPaths 的候選順序載入武將頭像／立繪 SpriteFrame。
 * 第一次使用時載入 data/general-art-paths.json；載不到就用預設規則。
 */
import { Rect, Size, SpriteFrame } from 'cc';
import { services } from '../../core/managers/ServiceLoader';
import { BloodlineGraph } from '../../core/services/BloodlineGraph';
import { familyChildLookPaths } from '../../core/systems/ChildLook';
import {
    GENERAL_ART_PATHS_JSON,
    avatarCandidates,
    avatarPlaceholderPath,
    bustCandidates,
    configureGeneralArtPaths,
    firstKnownGender,
    generalIdFromKey,
    isFemaleGender,
    portraitCandidates,
} from '../../core/systems/GeneralArtPaths';
import { actorHeadPaths, faceCropOf } from '../life/LifeActorHead';
import { qheadCandidates } from '../../core/systems/AvatarTalkHead';
import {
    INSTRUCTOR_CARD_ART_MAP_JSON,
    instructorArtGeneralIdOf,
    isInstructorCardId,
    isInstructorCatalogCardId,
    catalogCardArtGeneralId,
    type InstructorCatalogCardRef,
    type InstructorCardArtEntry,
} from '../../core/systems/InstructorCardArt';

let _configReady: Promise<void> | null = null;
let _index: Promise<Map<string, { name?: string; gender?: string }>> | null = null;
let _catalogCards: Promise<readonly InstructorCatalogCardRef[]> | null = null;
let _instructorEntries: Promise<readonly InstructorCardArtEntry[]> | null = null;

/** 輕量的 generals-index（只讀一次）：uid → 名字、性別。 */
function indexRows(): Promise<Map<string, { name?: string; gender?: string }>> {
    if (!_index) {
        _index = services().resource.loadJson('data/generals-index')
            .then((raw: any) => {
                const rows: any[] = Array.isArray(raw) ? raw : (raw?.data ?? []);
                return new Map<string, { name?: string; gender?: string }>(
                    rows.filter((r) => r?.uid).map((r) => [r.uid, { name: r.name, gender: r.gender }]));
            })
            .catch(() => new Map<string, { name?: string; gender?: string }>());
    }
    return _index;
}

/** 未知頭像要分男女：名將查索引；後代不在索引裡，改查名冊與血統圖。 */
function genderOf(id: string): Promise<string | undefined> {
    return indexRows().then((m) => firstKnownGender([
        () => m.get(id)?.gender,
        () => services().session.roster.find((general) => general.id === id)?.gender,
        () => BloodlineGraph.getInstance().getPerson(id)?.gender,
    ]));
}

/** 只知道名字時找武將 id：先名冊、再武將索引（沒招募到的也查得到）。查不到回 undefined。 */
export async function generalIdByName(name: string): Promise<string | undefined> {
    const own = services().session.roster.find((general) => general.name === name)?.id;
    if (own) return own;
    for (const [id, row] of await indexRows()) if (row.name === name) return id;
    return undefined;
}

/** 武將原名（繁中；四語譯名由畫面層查 life.find.name）。查不到回 undefined。 */
export async function generalRawNameOf(id: string): Promise<string | undefined> {
    const rows = await indexRows();
    try {
        return rows.get(id)?.name
            ?? services().session.roster.find((general) => general.id === id)?.name
            ?? BloodlineGraph.getInstance().getPerson(id)?.name;
    } catch {
        return undefined;
    }
}

export function ensureGeneralArtConfig(): Promise<void> {
    if (!_configReady) {
        _configReady = services().resource.loadJson(GENERAL_ART_PATHS_JSON)
            .then((raw) => { configureGeneralArtPaths(raw); })
            .catch(() => undefined);
    }
    return _configReady;
}

async function firstLoadable(paths: readonly string[]): Promise<SpriteFrame | null> {
    const res = services().resource;
    for (const p of paths) {
        const frame = await res.loadSpriteFrame(p).catch(() => null);
        if (frame) return frame;
    }
    return null;
}

async function firstBorrowable(paths: readonly string[]): Promise<BorrowedPortrait | null> {
    const res = services().resource;
    for (const path of paths) {
        const frame = await res.loadSpriteFrame(path).catch(() => null);
        if (frame) return { frame, release: () => res.releaseSpriteFrame(path, frame) };
    }
    return null;
}

const _chibiFaces = new WeakMap<SpriteFrame, SpriteFrame>();

/** 本人 Q 版裁臉（另做一張 SpriteFrame，不動共用快取那張）；沒有 Q 版回 null。 */
async function ownChibiFace(id: string): Promise<SpriteFrame | null> {
    const chibi = await loadGeneralChibi(id);
    return chibi ? chibiFaceOf(chibi) : null;
}

/** 裁臉與原圖共用貼圖：借用者要借著原圖那一份，臉才不會被銷毀 */
function chibiFaceOf(chibi: { path: string; frame: SpriteFrame }): SpriteFrame {
    const cached = _chibiFaces.get(chibi.frame);
    if (cached) return cached;
    const whole = chibi.frame.rect;
    const crop = whole ? faceCropOf(chibi.path, whole.width, whole.height) : null;
    if (!crop) return chibi.frame;
    const face = new SpriteFrame();
    face.packable = false;
    face.texture = chibi.frame.texture;
    face.rect = new Rect(whole.x + crop.x, whole.y + crop.y, crop.size, crop.size);
    face.originalSize = new Size(crop.size, crop.size);
    _chibiFaces.set(chibi.frame, face);
    return face;
}

/**
 * 頭像：正式頭像 → 自動裁切 →（女性）本人 Q 版裁臉 →（withPlaceholder 時）剪影。
 * genderHint：呼叫端手上已有性別時傳入（名門 NPC 等不在索引裡的人）。
 */
export async function loadGeneralAvatar(idOrPortraitKey: string, withPlaceholder = true, genderHint?: string | null): Promise<SpriteFrame | null> {
    await ensureGeneralArtConfig();
    const frame = await firstLoadable(avatarCandidates(idOrPortraitKey));
    if (frame) return frame;
    const id = generalIdFromKey(idOrPortraitKey);
    const gender = genderHint || await genderOf(id);
    const face = isFemaleGender(gender) ? await ownChibiFace(id) : null;
    if (face || !withPlaceholder) return face;
    return firstLoadable([avatarPlaceholderPath(gender)]);
}

/** 同 loadGeneralAvatar，但附上歸還；畫面上顯示的圖用這支（配 AvatarBorrows.borrowInto） */
export async function borrowGeneralAvatar(idOrPortraitKey: string, withPlaceholder = true, genderHint?: string | null): Promise<BorrowedPortrait | null> {
    await ensureGeneralArtConfig();
    const art = await firstBorrowable(avatarCandidates(idOrPortraitKey));
    if (art) return art;
    const id = generalIdFromKey(idOrPortraitKey);
    const gender = genderHint || await genderOf(id);
    const chibi = isFemaleGender(gender) ? await borrowGeneralChibi(id) : null;
    if (chibi) return { frame: chibiFaceOf(chibi), release: chibi.release };
    return withPlaceholder ? firstBorrowable([avatarPlaceholderPath(gender)]) : null;
}

export async function borrowFemaleStandIn(idOrPortraitKey: string): Promise<BorrowedPortrait | null> {
    await ensureGeneralArtConfig();
    const gender = await genderOf(generalIdFromKey(idOrPortraitKey));
    return isFemaleGender(gender) ? firstBorrowable([avatarPlaceholderPath(gender)]) : null;
}

export async function borrowGeneralChibi(id: string): Promise<(BorrowedPortrait & { path: string }) | null> {
    const path = actorHeadPaths(id)[2];
    const art = await firstBorrowable([path.replace(/\/texture$/, '')]);
    return art ? { ...art, path } : null;
}

export async function borrowAvatarTalkHead(id: string): Promise<BorrowedPortrait | null> {
    await ensureGeneralArtConfig();
    return (await firstBorrowable(qheadCandidates(id))) ?? (await borrowGeneralAvatar(id, false));
}

export async function borrowSharedAncestorIcon(id: string): Promise<BorrowedPortrait | null> {
    await ensureGeneralArtConfig();
    return firstBorrowable([avatarPlaceholderPath(await genderOf(generalIdFromKey(id)))]);
}

export async function borrowGeneralBust(id: string): Promise<BorrowedPortrait | null> {
    await ensureGeneralArtConfig();
    return firstBorrowable(bustCandidates(id));
}

/** 給自備最後一層佔位圖的呼叫端：女性回女版未知頭像，其餘回 null（照舊用自己的佔位圖）。 */
export async function loadFemaleStandIn(idOrPortraitKey: string): Promise<SpriteFrame | null> {
    await ensureGeneralArtConfig();
    const gender = await genderOf(generalIdFromKey(idOrPortraitKey));
    return isFemaleGender(gender) ? firstLoadable([avatarPlaceholderPath(gender)]) : null;
}

/** 自己的 Q 版全身圖（沒有頭像圖時給呼叫端裁臉）；沒有回 null。path 供 faceCropOf 判斷。 */
export async function loadGeneralChibi(id: string): Promise<{ path: string; frame: SpriteFrame } | null> {
    const path = actorHeadPaths(id)[2];
    const frame = await firstLoadable([path.replace(/\/texture$/, '')]);
    return frame ? { path, frame } : null;
}

/** 教官卡載圖對照表（只讀一次；讀不到視為空表，教官卡就走剪影）。 */
function instructorEntries(): Promise<readonly InstructorCardArtEntry[]> {
    if (!_instructorEntries) {
        _instructorEntries = services().resource.loadJson(INSTRUCTOR_CARD_ART_MAP_JSON)
            .then((raw: any) => (Array.isArray(raw?.entries) ? raw.entries as InstructorCardArtEntry[] : []))
            .catch(() => [] as InstructorCardArtEntry[]);
    }
    return _instructorEntries;
}

/**
 * 轉蛋結果卡的載圖 id：教官卡（SUP_）有對應武將時換成武將 id，其餘原樣回傳。
 * 一般武將不經過對照表，行為與改版前相同。
 */
export async function resolveGachaArtId(id: string): Promise<string> {
    if (isInstructorCatalogCardId(id)) {
        _catalogCards ??= services().resource.loadJson('data/instructor-cards')
            .then((raw: any) => (Array.isArray(raw?.cards) ? raw.cards as InstructorCatalogCardRef[] : []))
            .catch(() => [] as InstructorCatalogCardRef[]);
        return catalogCardArtGeneralId(id, await _catalogCards);
    }
    if (!isInstructorCardId(id)) return id;
    return instructorArtGeneralIdOf(id, await instructorEntries());
}

/** 台詞泡泡小 Q 頭：Q 頭 → 既有頭像；都沒有回 null（不補假圖，PROG-2-10470）。 */
export async function loadAvatarTalkHead(id: string): Promise<SpriteFrame | null> {
    await ensureGeneralArtConfig();
    return (await firstLoadable(qheadCandidates(id))) ?? (await loadGeneralAvatar(id, false));
}

/** 武將性別（給框色用）；查不到回 undefined。 */
export function generalGenderOf(id: string): Promise<string | undefined> {
    return genderOf(id);
}

/** 血統樹 1、2 代先祖用的共用低解析度圖示：只依性別取剪影，整棵樹共用同兩張貼圖（BUI-07）。 */
export async function loadSharedAncestorIcon(id: string): Promise<SpriteFrame | null> {
    await ensureGeneralArtConfig();
    return firstLoadable([avatarPlaceholderPath(await genderOf(generalIdFromKey(id)))]);
}

/** 立繪：依標準路徑規則。 */
export async function loadGeneralPortrait(idOrPortraitKey: string): Promise<SpriteFrame | null> {
    await ensureGeneralArtConfig();
    return firstLoadable(agedPortraitCandidates(idOrPortraitKey));
}

/** 家裡的孩子先試當前年齡的樣子，缺圖照原本的立繪；名冊還讀不到也照原本的 */
function agedPortraitCandidates(idOrPortraitKey: string): string[] {
    const plain = portraitCandidates(idOrPortraitKey);
    try {
        const session = services().session;
        const id = generalIdFromKey(idOrPortraitKey);
        const aged = familyChildLookPaths(id, session.roster, session.familyHost.service.get(id)?.kind);
        return aged.length ? [...aged, ...plain] : plain;
    } catch {
        return plain;
    }
}

export interface BorrowedPortrait { frame: SpriteFrame; release: () => void }

/** 同 loadGeneralPortrait，但附上「還掉這一份」；會離開的大圖畫面用這支 */
export async function borrowGeneralPortrait(idOrPortraitKey: string): Promise<BorrowedPortrait | null> {
    await ensureGeneralArtConfig();
    const res = services().resource;
    for (const path of agedPortraitCandidates(idOrPortraitKey)) {
        const frame = await res.loadSpriteFrame(path).catch(() => null);
        if (frame) return { frame, release: () => res.releaseSpriteFrame(path, frame) };
    }
    return null;
}

/** 劇情大頭的候選圖路徑（不載圖）：半身像優先，沒有才用立繪（同一套裁頭肩）；呼叫端依序交給 BigImageCache，全部失敗才退回頭像。 */
export async function generalHeadArtPaths(id: string): Promise<Array<{ path: string; kind: 'bust' | 'portrait' }>> {
    await ensureGeneralArtConfig();
    return [
        ...bustCandidates(id).map((path) => ({ path, kind: 'bust' as const })),
        ...portraitCandidates(id).map((path) => ({ path, kind: 'portrait' as const })),
    ];
}

/** 半身像（劇情／演出）：半身像 → 沒有就回 null，由呼叫端退回立繪並遮罩。 */
export async function loadGeneralBust(id: string): Promise<SpriteFrame | null> {
    await ensureGeneralArtConfig();
    return firstLoadable(bustCandidates(id));
}
