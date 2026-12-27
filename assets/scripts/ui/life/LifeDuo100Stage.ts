/**
 * LifeDuo100Stage — 小互動 100 的演出幾何（純函式，不依賴 cc、無中文）。
 * 兩人的手勢各取自現有 LifeStreetAct 小段子的一側，合成一段雙人腳本；另排兩顆二選一大按鈕。
 */
import type { Duo100BaseRelation, Duo100PairFacts } from '../../core/life/LifeDuo100';
import { sampleAct } from './LifeStreetAct';
import type { ActScript, ActSide, ActStep } from './LifeStreetAct';
import { layoutFindButton, unitOf, type Rect } from './LifeFindButtonLayout';
import type { MiniPose } from './LifeMiniModel';

/** 手勢 → 借哪個小段子的哪一側（yield、stare 沒有專屬段子：讓路借鞠躬、瞪視借點頭換怒氣圖示） */
export const DUO100_GESTURES: Readonly<Record<string, { act: string; side: ActSide; emote?: string }>> = {
    nod: { act: 'nod', side: 'B' },
    bow: { act: 'bow', side: 'A' },
    yield: { act: 'bow', side: 'A' },
    toast: { act: 'cheers', side: 'A' },
    hand_over: { act: 'give', side: 'A' },
    cold_avoid: { act: 'ignore', side: 'B' },
    stare: { act: 'nod', side: 'A', emote: 'anger' },
};

/** A 演左邊、B 演右邊；任一手勢找不到段子回 null */
export function duo100Script(gestureA: string, gestureB: string, acts: readonly ActScript[]): ActScript | null {
    let durationSec = 0;
    let base: ActScript | null = null;
    const steps: ActStep[] = [];
    const props: ActScript['props'][number][] = [];
    const sides: ActSide[] = ['A', 'B'];
    const gestures = [gestureA, gestureB];
    for (let i = 0; i < sides.length; i++) {
        const g = DUO100_GESTURES[gestures[i]];
        const act = g ? acts.find((a) => a.id === g.act) : undefined;
        if (!g || !act) return null;
        base = base ?? act;
        const mirror = g.side !== sides[i];
        for (const s of act.steps) {
            if (s.who.indexOf(g.side) < 0) continue;
            steps.push({
                ...s, who: [sides[i]],
                dx: mirror ? -s.dx : s.dx,
                face: s.face === null ? null : mirror ? (s.face === 1 ? -1 : 1) : s.face,
                emote: s.emote && g.emote ? g.emote : s.emote,
            });
        }
        // 道具由左邊那位的手勢決定，避免兩組疊在一起
        if (i === 0) props.push(...act.props);
        durationSec = Math.max(durationSec, act.durationSec);
    }
    return base ? { id: `duo100_${gestureA}_${gestureB}`, relation: '', durationSec, start: base.start, steps, props } : null;
}

/** 某一側在第 t 秒的姿勢，換成小互動演員吃的 MiniPose（dx 往對方為正）與頭上圖示 */
export function duo100PoseAt(script: ActScript, side: ActSide, t: number): { pose: MiniPose; emote: string | null } {
    const p = sampleAct(script, t)[side];
    const start = script.start[side];
    const toward = side === 'A' ? 1 : -1;
    const lean = 1 - Math.abs(p.tilt) / 150;
    return {
        pose: { dx: (p.x - start.x) * 2 * toward, dy: p.y, sx: p.sx, sy: p.sy * lean, away: p.face !== start.face },
        emote: p.emote,
    };
}

/** 兩人之間的事實。bond＝羈絆；record＝好感紀錄（null＝沒有）；story＝有互動紀錄 */
export function duo100Facts(bond: 'family' | 'oath' | 'mentor' | null, record: number | null, story: boolean): Duo100PairFacts {
    let base: Duo100BaseRelation = 'stranger';
    if (bond === 'family') base = 'family';
    else if (bond === 'oath') base = 'sworn';
    else if (record !== null && record <= -20) base = 'rival';
    else if (record !== null && record >= 30) base = 'friend';
    return { base, affinity: record, interacted: story || bond === 'mentor' };
}

/** 橫拿選項頁左半的立繪框：旁白框上方、左半邊；直拿或放不下回 null */
export function duo100FigureRect(w: number, h: number, caption: Rect): Rect | null {
    if (h > w) return null;
    const u = unitOf(w, h);
    const margin = 12 * u;
    const y = caption.y + caption.h + 8 * u;
    const height = h / 2 - margin - y;
    return height >= 80 * u ? { x: -w / 2 + margin, y, w: w / 2 - 2 * margin, h: height } : null;
}

export interface Duo100ChoiceLayout { buttons: [Rect, Rect]; caption: Rect; font: number; fits: boolean }

/** 兩顆大按鈕（直拿上下疊、橫拿左右並排）與上方的情境旁白框；放在找人鈕之上，避開 avoid。maxLen＝兩句中較長的字數 */
export function layoutDuo100Choice(w: number, h: number, maxLen: number, avoid: readonly Rect[] = []): Duo100ChoiceLayout {
    const u = unitOf(w, h);
    const tall = h > w;
    const margin = 12 * u;
    const gap = 10 * u;
    const bh = 60 * u;
    const bw = tall ? Math.min(w - 2 * margin, 340 * u) : Math.min((w - 2 * margin - gap) / 2, 300 * u);
    const rowW = tall ? bw : 2 * bw + gap;
    const buttonsH = tall ? 2 * bh + gap : bh;
    const capH = 36 * u;
    const rowH = buttonsH + gap + capH;
    const capAt = (y: number): Rect => ({ x: -rowW / 2, y: y + buttonsH + gap, w: rowW, h: capH });
    const font = Math.min(bh * 0.34, (bw - 20 * u) / Math.max(1, maxLen));
    const at = (y: number): [Rect, Rect] => {
        const x = -rowW / 2;
        return tall
            ? [{ x, y: y + bh + gap, w: bw, h: bh }, { x, y, w: bw, h: bh }]
            : [{ x, y, w: bw, h: bh }, { x: x + bw + gap, y, w: bw, h: bh }];
    };
    const find = layoutFindButton(w, h);
    const starts = [find.y + find.h + 8 * u, -h / 2 + margin];
    for (let s = 0; s < starts.length; s++) {
        for (let y = starts[s]; y + rowH <= h / 2 - margin; y += 8 * u) {
            const clear = avoid.every((r) => !(r.x < rowW / 2 && -rowW / 2 < r.x + r.w && r.y < y + rowH && y < r.y + r.h));
            if (clear) return { buttons: at(y), caption: capAt(y), font, fits: true };
        }
    }
    return { buttons: at(starts[1]), caption: capAt(starts[1]), font, fits: false };
}
