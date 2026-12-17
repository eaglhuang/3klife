// @spec-source → 市井大街路人說話（PROG-2-12457）
/**
 * PasserbyTalkModel — 路人的固定職業與泡泡排版（純計算，不依賴 cc）
 * 座標與 LifeStreetModel 相同：原點在畫面中心、x 向右、y 向上；Rect 為左下角＋寬高。
 */
import type { PasserbyLineKind, PasserbyMood } from '../../core/dialogue/PasserbyLineService';

export interface TalkRect { x: number; y: number; w: number; h: number }

export interface PasserbyTalkConfig {
    /** 同時在街上的路人上限 */
    maxVisible: { landscape: number; portrait: number };
    /** 路人 Q 頭大小＝武將 Q 頭的幾倍 */
    sizeRel: number;
    /** 腳底落在地面帶高度的哪一段：站在武將後面、靠店門，泡泡才有空位 */
    depthRel: { landscape: readonly number[]; portrait: readonly number[] };
    maxBubbles: number;
    recentLimit: number;
    maxLoadedFiles: number;
    chatterSec: readonly number[];
    showSec: { base: number; perChar: number; max: number };
    fontPx: { landscape: number; portrait: number };
    segments: readonly { venueId: string; to: number; occupations: readonly string[] }[];
}

/** 一位固定的路人 */
export interface Passerby {
    index: number;
    occupation: string;
    /** 左右位置（0～1，整條街） */
    home: number;
    /** 前後位置（0＝最靠前，1＝最靠店門） */
    depth: number;
}

/** 全街的路人名單：每種職業一位，站在自己店面那一段路；前後錯開，不排成一列 */
export function passerbyPeople(cfg: PasserbyTalkConfig): Passerby[] {
    const out: Passerby[] = [];
    let from = 0;
    for (const seg of cfg.segments) {
        seg.occupations.forEach((occupation, j) => {
            const index = out.length;
            out.push({
                index,
                occupation,
                home: from + ((seg.to - from) * (j + 0.5)) / seg.occupations.length,
                depth: (0.35 + index * 0.6180339887) % 1,
            });
        });
        from = seg.to;
    }
    return out;
}

/** 挑 count 位上街：把街平分成 count 格、每格挑最近的一位；seq（時段）每進一格就整體挪一點，換一批人 */
export function pickPassersby(people: readonly Passerby[], count: number, seq: number): Passerby[] {
    const want = Math.max(0, Math.min(people.length, Math.floor(count)));
    const shift = ((seq * 0.6180339887) % 1) - 0.5;
    const out: Passerby[] = [];
    for (let k = 0; k < want; k++) {
        const target = (k + 0.5 + shift * 0.9) / want;
        const left = people.filter((p) => !out.includes(p));
        out.push(left.reduce((a, b) => (Math.abs(b.home - target) < Math.abs(a.home - target) ? b : a)));
    }
    return out;
}

/** 連點同一人：招呼 → 閒話 → 閒話 → 告別，再從頭 */
export function tapLineKind(tapCount: number): PasserbyLineKind {
    return (['greet', 'idle', 'idle', 'farewell'] as const)[tapCount % 4];
}

/** 心情：同一人同一時段固定；晚上多半累了（slot 1～7） */
export function passerbyMood(index: number, slotSeq: number, slot: number): PasserbyMood {
    const k = (index * 7 + slotSeq * 3) % 10;
    if (slot >= 6) return k < 6 ? 'tired' : 'normal';
    return k < 4 ? 'normal' : k < 7 ? 'happy' : k < 9 ? 'worried' : 'tired';
}

export function bubbleSeconds(cfg: PasserbyTalkConfig, text: string): number {
    return Math.min(cfg.showSec.max, cfg.showSec.base + text.length * cfg.showSec.perChar);
}

/** 估文字寬（單位：字級）；中日文全形算 1，其餘算 0.56 */
function textEm(text: string): number {
    let em = 0;
    for (const ch of Array.from(text)) em += ch.charCodeAt(0) >= 0x2e80 ? 1 : 0.56;
    return em;
}

export interface BubbleSize { w: number; h: number; pad: number; lineHeight: number }

/** 泡泡尺寸：字級固定不縮，字多就加寬、再加行 */
export function bubbleSize(text: string, fontPx: number, viewW: number): BubbleSize {
    const pad = Math.round(fontPx * 0.5);
    const lineHeight = Math.round(fontPx * 1.25);
    const em = textEm(text);
    const maxEm = Math.max(6, (viewW * 0.9 - pad * 2) / fontPx);
    // 目標兩行，長句才更多行；每行留 1.5 個字寬給斷行
    const widthEm = Math.min(maxEm, Math.max(5, Math.min(18, em / 2 + 1.5)));
    const lines = em <= widthEm - 0.2 ? 1 : Math.ceil(em / (widthEm - 1.5));
    return { w: Math.ceil(widthEm * fontPx) + pad * 2, h: lines * lineHeight + pad * 2, pad, lineHeight };
}

export function rectsOverlap(a: TalkRect, b: TalkRect): boolean {
    return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

/** 這個人的臉是不是被擋住 */
export function isCovered(who: TalkRect, avoid: readonly TalkRect[]): boolean {
    const face: TalkRect = { x: who.x + who.w * 0.25, y: who.y + who.h * 0.25, w: who.w * 0.5, h: who.h * 0.5 };
    return avoid.some((a) => rectsOverlap(a, face));
}

/** 泡泡底邊離頭頂的距離（佔頭高的比例），也就是尾巴長度 */
export const BUBBLE_GAP_REL = 0.22;

/**
 * 泡泡貼在說話的人頭上：先放正中，擋到就往左或往右靠（仍貼著頭頂、尾巴一樣短）。
 * 必須整個在 view 內、不碰任何 avoid；都不行回 null，這次就不說。
 * 本人被 avoid（武將）遮住時也不說，否則尾巴會像指著武將。
 */
export function placeBubble(speaker: TalkRect, size: BubbleSize, view: TalkRect, avoid: readonly TalkRect[]): TalkRect | null {
    const cx = speaker.x + speaker.w / 2;
    const y = speaker.y + speaker.h * (1 + BUBBLE_GAP_REL);
    if (size.w > view.w || y < view.y || y + size.h > view.y + view.h) return null;
    const edge = size.w / 2 - size.pad * 2; // 尾巴根部要留在泡泡底邊的直線段上
    if (cx < view.x + size.pad * 2 || cx > view.x + view.w - size.pad * 2) return null; // 人在畫面邊緣外
    if (isCovered(speaker, avoid)) return null;
    for (const shift of [0, -0.5, 0.5, -1, 1]) {
        const x = Math.min(view.x + view.w - size.w, Math.max(view.x, cx - size.w / 2 + shift * edge));
        const r = { x, y, w: size.w, h: size.h };
        if (!avoid.some((a) => rectsOverlap(a, r))) return r;
    }
    return null;
}
