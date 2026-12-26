/**
 * BondCeremonyModel — 羈絆儀式演出的資料與版面（純邏輯，不依賴 cc、不存檔、不發獎勵）。
 * 其他階段只要多加一份 CeremonyScript 就能演；末鏡藏品由畫面交給共用領獎畫面。
 */

export type CeremonyFocus =
    /** 圖片焦點；path 為 resources 下不含副檔名的路徑，tagKey 掛暫代圖名字 */
    | { readonly kind: 'image'; readonly path: string; readonly tagKey: string }
    /** 還沒有圖的道具：畫簡單示意並掛名字 */
    | { readonly kind: 'incense'; readonly tagKey: string }
    /** 參與者頭像並列 */
    | { readonly kind: 'cast' };

export interface CeremonyShot {
    readonly sec: number;
    readonly focus: CeremonyFocus;
    readonly captionKey: string;
}

export type CeremonyCast = { readonly generalId: string } | { readonly silhouette: 'male' | 'female'; readonly name?: string };

export interface CeremonyScript {
    readonly id: string;
    readonly shots: readonly CeremonyShot[];
    readonly keepsakeKey: string;
    /** true＝重播也演完整版（結義第 5 階） */
    readonly replayFull?: boolean;
}

/** 點任一處離開藏品前先停多久（秒） */
export const CEREMONY_LEAVE_HOLD_SEC = 0.6;

/** 看過同類儀式後的短版秒數 */
export const CEREMONY_SHORT_SEC = 2;

/** 第一次完整演；看過同一套後只留最後一鏡（仍可略過、照樣收藏品）。replayFull 的儀式每次都完整演 */
export function ceremonyShots(script: CeremonyScript, seen: boolean): readonly CeremonyShot[] {
    return seen && !script.replayFull ? [{ ...script.shots[script.shots.length - 1], sec: CEREMONY_SHORT_SEC }] : script.shots;
}

export interface CeremonyPlayOptions {
    /** 直接演短版 */
    readonly seen: boolean;
    /** 停在第幾鏡（從 1 起；超過鏡數＝停在藏品畫面）；null＝照常播 */
    readonly holdShot: number | null;
}

/** QA 截圖用：&bondCeremonySeen=1 看短版、&bondCeremonyShot=N 停在第 N 鏡 */
export function ceremonyQaOptions(search: string | undefined): CeremonyPlayOptions {
    const shot = /[?&]bondCeremonyShot=([1-9])(?=&|#|$)/.exec(search ?? '');
    return { seen: /[?&]bondCeremonySeen=1(?=&|#|$)/.test(search ?? ''), holdShot: shot ? Number(shot[1]) : null };
}

/** 結義第 5 階 */
export const SWORN5_CEREMONY: CeremonyScript = {
    id: 'sworn5',
    replayFull: true,
    shots: [
        { sec: 3, focus: { kind: 'incense', tagKey: 'life.bond.ceremony.tag.incense' }, captionKey: 'life.bond.ceremony.sworn5.shot1' },
        { sec: 4, focus: { kind: 'image', path: 'sprites/items/item_dukang_wine', tagKey: 'life.bond.ceremony.tag.wine' }, captionKey: 'life.bond.ceremony.sworn5.shot2' },
        { sec: 4, focus: { kind: 'cast' }, captionKey: 'life.bond.ceremony.sworn5.shot3' },
    ],
    keepsakeKey: 'life.bond.keepsake.sworn5',
};

/** ?bondCeremonyQa=1 用三位武將；=2 用男女通用剪影；沒帶旗標回 null */
export function ceremonyQaCast(search: string | undefined): readonly CeremonyCast[] | null {
    const m = /[?&]bondCeremonyQa=([12])(?=&|#|$)/.exec(search ?? '');
    if (!m) return null;
    return m[1] === '1'
        ? [{ generalId: 'liu-bei' }, { generalId: 'guan-yu' }, { generalId: 'zhang-fei' }]
        : [{ silhouette: 'male' }, { silhouette: 'female' }];
}

export interface CeremonyRect { x: number; y: number; w: number; h: number }
export interface CeremonyLayout { focus: CeremonyRect; caption: CeremonyRect; skip: CeremonyRect; fontPx: number }

/** 座標原點在左下。直拿：焦點中央偏上、字在下方；橫拿：焦點左中、字在右下；略過固定右下且不小於 44 CSS px */
export function ceremonyLayout(w: number, h: number): CeremonyLayout {
    const u = Math.min(w, h) / 390; // 1 CSS px
    const pad = 16 * u;
    const skip = { x: w - pad - 88 * u, y: pad, w: 88 * u, h: 48 * u };
    const fontPx = Math.ceil(18 * u);
    const captionY = skip.y + skip.h + 12 * u;
    if (h >= w) {
        const side = Math.min(w * 0.82, h * 0.42);
        return { focus: { x: (w - side) / 2, y: h * 0.58 - side / 2, w: side, h: side }, caption: { x: pad, y: captionY, w: w - pad * 2, h: 88 * u }, skip, fontPx };
    }
    const side = Math.min(w * 0.4, h * 0.72);
    const captionX = w * 0.57;
    return { focus: { x: w * 0.32 - side / 2, y: h * 0.52 - side / 2, w: side, h: side }, caption: { x: captionX, y: captionY, w: w - pad - captionX, h: 88 * u }, skip, fontPx };
}
