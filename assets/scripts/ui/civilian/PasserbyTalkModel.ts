// @spec-source → 市井大街路人說話（PROG-2-12457）
/**
 * PasserbyTalkModel — 路人的固定職業與泡泡排版（純計算，不依賴 cc）
 * 座標與 LifeStreetModel 相同：原點在畫面中心、x 向右、y 向上；Rect 為左下角＋寬高。
 */
import type { PasserbyLineKind, PasserbyMood } from '../../core/dialogue/PasserbyLineService';

export interface TalkRect { x: number; y: number; w: number; h: number }

export interface PasserbyTalkConfig {
    maxBubbles: number;
    recentLimit: number;
    maxLoadedFiles: number;
    chatterSec: readonly number[];
    showSec: { base: number; perChar: number; max: number };
    fontPx: { landscape: number; portrait: number };
    segments: readonly { venueId: string; to: number; occupations: readonly string[] }[];
    glyph: Readonly<Record<string, string>>;
}

/** 第 index 位路人的固定位置（0～1）：黃金比例散開，人數增減時原本的人不會換位置 */
export function passerbyHome01(index: number): number {
    return (0.1 + index * 0.6180339887) % 1;
}

function segmentIndex(cfg: PasserbyTalkConfig, x01: number): number {
    const i = cfg.segments.findIndex((s) => x01 < s.to);
    return i < 0 ? cfg.segments.length - 1 : i;
}

/** 第 index 位路人的固定職業：看他落在哪一段路，同一段的人輪流拿該段的職業 */
export function passerbyOccupation(cfg: PasserbyTalkConfig, index: number): string {
    const seg = segmentIndex(cfg, passerbyHome01(index));
    let nth = 0;
    for (let i = 0; i < index; i++) if (segmentIndex(cfg, passerbyHome01(i)) === seg) nth++;
    const list = cfg.segments[seg].occupations;
    return list[nth % list.length];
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

/**
 * 替說話的人找泡泡位置：先放頭上正中，再左右挪、往上抬；必須整個在 view 內、不碰任何 avoid。
 * 找不到回 null（呼叫端就不說這句，或先收起來）。
 */
export function placeBubble(speaker: TalkRect, size: { w: number; h: number }, view: TalkRect, avoid: readonly TalkRect[]): TalkRect | null {
    if (size.w > view.w || size.h > view.h) return null;
    const cx = speaker.x + speaker.w / 2;
    if (cx < view.x || cx > view.x + view.w) return null; // 人已滑出畫面
    const gap = speaker.h * 0.3;
    // 最多抬到離頭 10 個身高（直屏街上擠，要抬到店門前那一帶）；尾巴會一路連到說話的人
    for (let lift = 0; lift <= 20; lift++) {
        const y = speaker.y + speaker.h + gap + lift * speaker.h * 0.5;
        if (y + size.h > view.y + view.h) break;
        if (y < view.y) continue;
        for (const shift of [0, -0.2, 0.2, -0.4, 0.4]) {
            const x = Math.min(view.x + view.w - size.w, Math.max(view.x, cx - size.w / 2 + shift * size.w));
            const r = { x, y, w: size.w, h: size.h };
            if (!avoid.some((a) => rectsOverlap(a, r))) return r;
        }
    }
    // 上方沒位置就換到腳下
    const under = speaker.y - gap - size.h;
    if (under >= view.y && under + size.h <= view.y + view.h) {
        for (const shift of [0, -0.2, 0.2, -0.4, 0.4]) {
            const x = Math.min(view.x + view.w - size.w, Math.max(view.x, cx - size.w / 2 + shift * size.w));
            const r = { x, y: under, w: size.w, h: size.h };
            if (!avoid.some((a) => rectsOverlap(a, r))) return r;
        }
    }
    return null;
}
