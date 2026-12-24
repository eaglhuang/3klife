// @spec-source → 學府手機版「風華祭勝利舞台」（樣稿 風華祭勝利舞台-樣稿-1224；裝飾改絲綢垂幔、燈籠串、花瓣與金箔）
/**
 * AcademyFestivalStageLayout — 風華祭前三名的直式頒獎舞台（純 TS，不依賴 cc）。
 *
 * 背景、色調、裝飾開關與配色全部讀 resources/data/academy-festival-stage.json。
 * 金、銀、銅共用同一座舞台，只換配色與稱號。progress 0～1 是一次性的進場（主角落地、全場一亮、
 * 同伴齊跳、數字累加）；idle 0～1 是進場後循環的待機（花瓣飄落、燈籠輕晃、同伴輪流跳）。
 * 同色的花瓣、金箔、燈籠零件都併在同一個向量節點，節點數不隨片數增加（手機記憶體）。
 * 獎勵數字直接用 contest 算好的值；本檔不發獎。
 */
import type { AcademyFestivalContestResult } from '../../core/systems/nurture/AcademyFestivalContest';
import themeRaw from '../../../resources/data/academy-festival-stage.json';
import { BUTTON, CARD, SKIN, flat, glyph } from './AcademyMobileSkin';
import { uxFitText, uxTextWidth, type UxFrame, type UxItem, type UxPaintSpec, type UxRect } from './UxDraw';

/** 舞台外觀設定（換圖換色只改 JSON） */
export const ACADEMY_FESTIVAL_STAGE_THEME = themeRaw;

/** 舞台進場長度（progress 0→1） */
export const ACADEMY_FESTIVAL_STAGE_MS = 2600;
/** 獎勵跳出的節奏，和統一領獎畫面（RewardMotion）一致：秒 */
export const ACADEMY_FESTIVAL_GAIN_AT = 1.2;
export const ACADEMY_FESTIVAL_GAIN_STEP = 0.42;

/** 跳出後第 t 秒的字級倍率（同 RewardMotion.popNode：0.3 → 1.14 → 1）；還沒輪到回 0 */
export function academyFestivalPopScale(t: number): number {
    if (t < 0) return 0;
    if (t >= 0.3) return 1;
    if (t >= 0.16) return 1.14 - ((t - 0.16) / 0.14) * 0.14;
    const u = t / 0.16;
    return 0.3 + 0.84 * u * (2 - u);
}

/** 前三名才上舞台 */
export function academyFestivalHasStage(rank: number): boolean {
    return rank >= 1 && rank <= 3;
}

export interface AcademyFestivalStageInput {
    readonly result: Readonly<AcademyFestivalContestResult>;
    readonly teammates: readonly string[];
    readonly studentName: string;
    readonly rewardGranted: boolean;
    /** 實際加到的好感（各對象不同時是範圍寫法） */
    readonly affinityText: string;
}

export interface AcademyFestivalStageKit {
    /** 本頁翻譯鍵（不含前綴） */
    t(key: string, ...args: (string | number)[]): string;
    nameOf(id: string): string;
    readonly studentPaths: string[];
    readonly studentShadow: string;
    npcPaths(id: string): string[];
    readonly npcShadow: string;
}

const BTN_H = 72;
const PAD = 12;
const FONT_MIN = 16;

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));
const span = (p: number, from: number, to: number): number => clamp01((p - from) / (to - from));
const frac = (v: number): number => v - Math.floor(v);
/** 固定的假亂數：同一格永遠同一個值 */
const noise = (i: number, salt: number): number => frac(Math.sin(i * 127.1 + salt * 311.7) * 43758.5453);

function fitLine(text: string, size: number, width: number): number {
    let s = size;
    while (s > FONT_MIN && uxTextWidth(text, s) > width) s--;
    return s;
}

export function academyFestivalStageItems(
    f: UxFrame, input: AcademyFestivalStageInput, progress: number, idle: number, kit: AcademyFestivalStageKit,
): UxItem[] {
    const p = clamp01(progress);
    const { x, y, w, h } = f.safe;
    const left = x + PAD;
    const iw = w - PAD * 2;
    const cx = x + w / 2;
    const rank = input.result.rank;
    const theme = ACADEMY_FESTIVAL_STAGE_THEME;
    const medal = theme.medals[rank - 1] ?? theme.medals[0];
    const suffix = rank === 2 || rank === 3 ? String(rank) : '';
    const full = { x: 0, y: 0, w: f.w, h: f.h };

    // 由下往上的高度分配：按鈕 → 獎勵 → 同伴 → 主角
    const btnTop = y + h - PAD - BTN_H;
    const rewardH = input.rewardGranted ? 60 : 0;
    const rewardTop = btnTop - 10 - rewardH;
    const mateH = 132;
    const mateTop = rewardTop - (rewardH ? 8 : 0) - mateH;
    const floorY = mateTop - 46;
    // 賀詞尺寸先算：長語言換兩行時主角區往下讓，名次徽章才不會被蓋到
    const say = kit.t(`stage.line${suffix}`, input.studentName);
    const sayW = Math.min(iw - 16, Math.max(200, uxTextWidth(say, FONT_MIN) + 40));
    const fit = uxFitText(say, sayW - 20, 48, FONT_MIN, FONT_MIN);
    const sayH = Math.max(28, Math.min(50, fit.height + 6));
    const champTop = y + Math.max(118, 88 + sayH + 10);
    const champH = Math.min(380, floorY - champTop);
    const feetY = Math.min(floorY, champTop + champH + Math.max(0, (floorY - champTop - champH) / 2));

    const out: UxItem[] = [];
    /** 絕對座標的多邊形／折線，全部併成一個向量節點 */
    const shape = (color: string, paths: number[][], stroke?: number): void => {
        out.push({ k: 'shape', color, paths: paths.map((pts) => pts.map((v, i) => v / (i % 2 ? f.h : f.w))), ...(stroke ? { stroke } : {}), ...full });
    };
    const ellipse = (ex: number, ey: number, rx: number, ry: number, n = 24): number[] => {
        const pts: number[] = [];
        for (let i = 0; i < n; i++) pts.push(ex + rx * Math.cos((i / n) * Math.PI * 2), ey + ry * Math.sin((i / n) * Math.PI * 2));
        return pts;
    };
    const box = (rect: UxRect, paint: UxPaintSpec): void => { out.push({ k: 'box', style: 'paper', paint, ...rect }); };
    const label = (text: string, size: number, rect: UxRect, tint: string = SKIN.ink, outline?: string, align: 'left' | 'center' = 'center'): void => {
        out.push({ k: 'text', text, size: fitLine(text, size, rect.w), color: 'ink', tint, bold: true, align, ...(outline ? { outline } : {}), ...rect });
    };
    const picture = (paths: string[], shadow: string, rect: UxRect): void => {
        out.push({ k: 'image', path: paths[0], ...(paths.length > 1 ? { alts: paths.slice(1) } : {}), shadowPath: shadow, bright: 1, fit: 'contain', ...rect });
    };

    // 夜景：背景壓暗偏藍 → 夜色罩
    out.push({ k: 'box', style: 'cover', ...full });
    out.push({ k: 'image', path: theme.background.path, bright: theme.background.bright, tint: theme.background.tint, ...full });
    out.push({ k: 'box', style: 'cover', paint: flat(theme.background.overlay, 0), ...full });
    // 點畫面任何地方＝繼續鈕（動畫中先演完，演完就領獎收起）
    out.push({ k: 'image', path: '', bright: 1, action: 'next', ...full });

    // 滿月（佔位）：主角正後方
    if (theme.moon.enabled) {
        const d = Math.min(champH * theme.moon.radius * 2, w - 8);
        const my = feetY - champH * 0.62;
        box({ x: cx - d * 0.6, y: my - d * 0.6, w: d * 1.2, h: d * 1.2 }, flat(theme.moon.glow));
        box({ x: cx - d / 2, y: my - d / 2, w: d, h: d }, flat(theme.moon.color));
    }

    // 聚光：落地那一下全場一亮
    const landed = 0.3;
    const flash = p < landed ? 0 : 1 - span(p, landed, 0.62);
    const hex2 = (v: number): string => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0');
    const beam = (topX: number, botX: number, half: number, alpha: number): void => {
        shape(`${theme.spotlight.beam}${hex2(alpha)}`, [[topX - 10, 0, topX + 10, 0, botX + half, feetY + 10, botX - half, feetY + 10]]);
    };
    const lift = flash * 46;
    beam(x + w * 0.04, cx - 16, 66, 24 + lift);
    beam(x + w * 0.96, cx + 16, 66, 24 + lift);
    beam(cx, cx, 108, 14 + lift * 0.6);
    beam(cx, cx, 56, 18 + lift * 0.6);
    const haloY = feetY - champH * 0.45;
    for (const [r, alpha] of [[0.52, 7], [0.45, 8], [0.38, 10], [0.31, 12], [0.24, 14], [0.17, 16]] as const) {
        const d = Math.min(champH * r * 2, w - 8);
        box({ x: cx - d / 2, y: haloY - d / 2, w: d, h: d }, flat(`${theme.spotlight.halo}${hex2(alpha + flash * 24)}`));
    }

    // 絲綢垂幔：上緣三道弧形帷、左右兩幅束起的長幔
    const { main: silk, dark: silkDark, light: silkLight } = theme.silk;
    const sideDrop = feetY - 40;
    if (theme.silk.enabled) {
        for (const side of [0, 1]) {
            const mx = (v: number): number => (side ? f.w - v : v);
            const poly = (pts: number[]): number[] => pts.map((v, i) => (i % 2 ? v : mx(v)));
            shape(silkDark, [poly([0, 0, x + 46, 0, x + 34, sideDrop * 0.34, x + 12, sideDrop * 0.58, x + 26, sideDrop * 0.8, x + 34, sideDrop, 0, sideDrop + 14])]);
            shape(silk, [poly([0, 0, x + 28, 0, x + 18, sideDrop * 0.34, x + 6, sideDrop * 0.58, x + 12, sideDrop * 0.82, x + 16, sideDrop + 6, 0, sideDrop + 10])]);
            shape(silkLight, [poly([x + 9, 0, x + 6, sideDrop * 0.34, x + 3, sideDrop * 0.57]), poly([x + 36, 0, x + 27, sideDrop * 0.3, x + 11, sideDrop * 0.56])], 3);
            shape(medal.main, [poly([0, sideDrop * 0.55, x + 14, sideDrop * 0.57, x + 14, sideDrop * 0.61, 0, sideDrop * 0.6])]);
        }
        const swagW = f.w / 3;
        const swags: number[][] = [];
        const hems: number[][] = [];
        const folds: number[][] = [];
        for (let i = 0; i < 3; i++) {
            const pts = [i * swagW, 0];
            const hem: number[] = [];
            const fold: number[] = [];
            for (let j = 0; j <= 10; j++) {
                const u = j / 10;
                const sx = i * swagW + u * swagW;
                const sag = Math.sin(u * Math.PI);
                hem.push(sx, y + 14 + sag * 30);
                fold.push(sx, y + 6 + sag * 17);
            }
            pts.push(...hem, (i + 1) * swagW, 0);
            swags.push(pts);
            hems.push(hem);
            folds.push(fold);
        }
        shape(silk, swags);
        shape(silkLight, folds, 4);
        shape(medal.main, hems, 3);
    }

    // 燈籠串：左右各一串三盞，隨待機輕晃
    const glows: number[][] = [];
    const cords: number[][] = [];
    const bodies: number[][] = [];
    const ribs: number[][] = [];
    const caps: number[][] = [];
    for (const side of theme.lanterns.enabled ? [0, 1] : []) {
        const lx = side ? x + w - 34 : x + 34;
        const topY = y + 34;
        const sway = Math.sin((idle * 3 + side * 0.4) * Math.PI * 2) * 4;
        const gap = Math.max(40, Math.min(64, (mateTop - topY - (side ? 150 : 262)) / 2.5));
        // 左串讓開名次牌
        const first = topY + (side ? 118 : 240);
        const cord = [lx, topY];
        for (let n = 0; n < 3; n++) {
            const ly = first + n * gap;
            const dx = lx + sway * (0.5 + n * 0.35);
            const r = n === 1 ? 17 : 14;
            cord.push(dx, ly);
            glows.push(ellipse(dx, ly, r * 1.9, r * 1.7, 18));
            bodies.push(ellipse(dx, ly, r, r * 0.88, 18));
            ribs.push([dx - r * 0.4, ly - r * 0.78, dx - r * 0.62, ly, dx - r * 0.4, ly + r * 0.78], [dx + r * 0.4, ly - r * 0.78, dx + r * 0.62, ly, dx + r * 0.4, ly + r * 0.78]);
            caps.push([dx - r * 0.5, ly - r - 2, dx + r * 0.5, ly - r - 2, dx + r * 0.5, ly - r * 0.75, dx - r * 0.5, ly - r * 0.75]);
            caps.push([dx - r * 0.5, ly + r * 0.75, dx + r * 0.5, ly + r * 0.75, dx + r * 0.5, ly + r + 2, dx - r * 0.5, ly + r + 2]);
            if (n === 2) caps.push([dx - 2.5, ly + r, dx + 2.5, ly + r, dx + 5, ly + r + 16, dx - 5, ly + r + 16]);
        }
        cords.push(cord);
    }
    if (theme.lanterns.enabled) {
        shape(theme.lanterns.cord, cords, 1.5);
        shape(theme.lanterns.glow, glows);
        shape(theme.lanterns.body, bodies);
        shape(theme.lanterns.rib, ribs, 1.5);
        shape(theme.lanterns.cap, caps);
    }

    // 舞台：下層鼓台＋上層圓台＋台緣燈
    const rx = Math.min(184, iw / 2);
    const lowY = feetY + 30;
    const drum = (dy: number, drx: number, dry: number, depth: number, side: string, top: string, rim: string): void => {
        const wall = [dy ? cx - drx : cx - drx, dy];
        for (let i = 0; i <= 14; i++) {
            const a = Math.PI - (i / 14) * Math.PI;
            wall.push(cx + drx * Math.cos(a), dy + depth + dry * Math.sin(a));
        }
        wall.push(cx + drx, dy);
        shape(side, [wall]);
        shape(rim, [ellipse(cx, dy, drx, dry, 32)]);
        shape(top, [ellipse(cx, dy, drx - 4, dry - 3, 32)]);
    };
    drum(lowY, rx, 30, 26, theme.platform.side, theme.platform.top, medal.main);
    drum(feetY, rx * 0.56, 19, 24, medal.main, theme.platform.upperTop, SKIN.white);
    shape('#0b253d40', [ellipse(cx, feetY, rx * 0.34, 10)]);
    const lamps: number[][] = [];
    for (let i = 0; i < 11; i++) {
        const a = Math.PI * (0.06 + (i / 10) * 0.88);
        const tw = 3.2 + Math.sin((idle * 6 + i * 0.5) * Math.PI) ** 2 * 1.4 + flash * 1.6;
        lamps.push(ellipse(cx + (rx - 2) * Math.cos(a), lowY + 30 * Math.sin(a) + 3, tw, tw, 8));
    }
    shape(theme.platform.lamp, lamps);

    // 花瓣與細金箔：併成三個節點
    const fall = p * 0.33 + idle;
    const petals: number[][][] = [[], []];
    const foil: number[][] = [];
    for (let i = 0; i < theme.petals.count + theme.foil.count; i++) {
        const py = frac(noise(i, 1) + fall) * (f.h + 20) - 10;
        const px = noise(i, 2) * f.w + Math.sin((idle * 2 + noise(i, 3)) * Math.PI * 2) * 12;
        const a = (noise(i, 4) + idle * (i % 3 + 1)) * Math.PI * 2;
        const c = Math.cos(a);
        const s = Math.sin(a);
        const local = (pts: number[]): number[] => {
            const res: number[] = [];
            for (let j = 0; j < pts.length; j += 2) res.push(px + pts[j] * c - pts[j + 1] * s, py + pts[j] * s + pts[j + 1] * c);
            return res;
        };
        if (i < theme.petals.count) petals[i % 2].push(local([-7, 0, -3, -4, 3, -4.5, 7, -1.5, 5, 0, 7, 1.5, 3, 4.5, -3, 4]));
        else foil.push(local([-1.6, -4, 1.6, -3, 1.2, 4, -2, 3]));
    }
    shape(theme.petals.colors[0], petals[0]);
    shape(theme.petals.colors[1], petals[1]);
    shape(theme.foil.color, foil);

    // 稱號緞帶
    const by = y + 34;
    const bw = iw - 20;
    const bx = left + 10;
    shape(medal.deep, [
        [bx - 8, by + 14, bx + 26, by + 14, bx + 26, by + 54, bx - 8, by + 54, bx + 6, by + 34],
        [bx + bw + 8, by + 14, bx + bw - 26, by + 14, bx + bw - 26, by + 54, bx + bw + 8, by + 54, bx + bw - 6, by + 34],
    ]);
    box({ x: bx + 12, y: by, w: bw - 24, h: 50 }, { fill: medal.main, edge: SKIN.white, line: 6, radius: 28 });
    label(kit.t(`title.stage${suffix}`), 32, { x: bx + 22, y: by + 4, w: bw - 44, h: 42 }, SKIN.white, medal.deep);

    // 一句賀詞（長語言最多兩行）
    const sayY = by + 54;
    box({ x: cx - sayW / 2, y: sayY, w: sayW, h: sayH }, { fill: '#fffffff2', edge: medal.main, line: 5, radius: 32 });
    out.push({ k: 'text', text: say, size: fit.size, color: 'ink', tint: SKIN.tealDeep, bold: true, wrap: true, align: 'center', valign: 'middle', x: cx - sayW / 2 + 10, y: sayY + 1, w: sayW - 20, h: sayH - 2 });

    // 主角：由上落下、落地壓一下
    const drop = span(p, 0, landed);
    const squash = Math.sin(span(p, landed, 0.42) * Math.PI);
    const bob = p >= 1 ? Math.abs(Math.sin(idle * 8 * Math.PI)) * 4 : 0;
    const champW = Math.max(150, Math.min(240, iw - 180));
    const ch = champH * (1 - squash * 0.06);
    const cw = champW * (1 + squash * 0.06);
    const cyTop = feetY + 4 - ch - (1 - drop * drop) * 90 - bob;
    picture(kit.studentPaths, kit.studentShadow, { x: cx - cw / 2, y: Math.max(0, cyTop), w: cw, h: ch });

    // 名次徽章：桂葉環＋名次＋總分
    const pop = span(p, 0.34, 0.52);
    const scale = pop <= 0 ? 0.6 : 0.6 + 0.4 * pop + Math.sin(pop * Math.PI) * 0.18;
    const mcx = x + 58;
    const mcy = champTop + 36;
    const mr = 27 * scale;
    const leaves: number[][] = [];
    for (const dir of [-1, 1]) {
        for (let i = 0; i < 6; i++) {
            const a = Math.PI / 2 + dir * (0.45 + i * 0.4);
            const lx = mcx + (mr + 7 * scale) * Math.cos(a);
            const ly = mcy + (mr + 7 * scale) * Math.sin(a);
            const tx = -Math.sin(a) * dir * 9 * scale;
            const ty = Math.cos(a) * dir * 9 * scale;
            leaves.push([lx - tx, ly - ty, lx + Math.cos(a) * 4 * scale, ly + Math.sin(a) * 4 * scale, lx + tx, ly + ty, lx - Math.cos(a) * 4 * scale, ly - Math.sin(a) * 4 * scale]);
        }
    }
    shape(medal.main, leaves);
    box({ x: mcx - mr, y: mcy - mr, w: mr * 2, h: mr * 2 }, { fill: medal.pale, edge: medal.main, line: 10, radius: 999 });
    label(String(rank), Math.round(30 * Math.min(1.2, scale)), { x: mcx - mr, y: mcy - mr, w: mr * 2, h: mr * 2 }, medal.deep);
    const plate = { x: mcx - 48, y: mcy + 34, w: 96, h: 54 };
    box(plate, { ...CARD, radius: 32 });
    label(kit.t('place', rank), FONT_MIN, { x: plate.x + 4, y: plate.y + 4, w: plate.w - 8, h: 22 }, SKIN.dim);
    label(input.result.playerTotal.toFixed(1), 22, { x: plate.x + 4, y: plate.y + 24, w: plate.w - 8, h: 27 }, medal.deep);

    // 主角名牌
    const nameW = Math.min(220, Math.max(140, uxTextWidth(input.studentName, 20) + 40));
    const nameY = feetY + 16;
    box({ x: cx - nameW / 2, y: nameY, w: nameW, h: 34 }, { fill: SKIN.white, edge: medal.main, line: 6, radius: 999 });
    label(input.studentName, 20, { x: cx - nameW / 2 + 10, y: nameY + 3, w: nameW - 20, h: 28 });

    // 同伴歡呼：落地瞬間齊跳一次，之後輪流小跳
    const together = Math.sin(span(p, landed, 0.52) * Math.PI) * 22;
    const colW = iw / 3;
    input.teammates.slice(0, 3).forEach((id, i) => {
        const hop = together + (p >= 1 ? Math.abs(Math.sin((idle * 6 + i / 3) * Math.PI)) * 9 : 0);
        const colX = left + i * colW;
        const imgH = 82;
        const imgY = mateTop + 28 + 22 - hop;
        shape('#0b253d40', [ellipse(colX + colW / 2, mateTop + mateH - 24, 26 - hop * 0.3, 6, 14)]);
        picture(kit.npcPaths(id), kit.npcShadow, { x: colX + 14, y: imgY, w: colW - 28, h: imgH });
        const name = kit.nameOf(id);
        const nw = Math.min(colW - 4, Math.max(64, uxTextWidth(name, FONT_MIN) + 20));
        box({ x: colX + (colW - nw) / 2, y: mateTop + mateH - 24, w: nw, h: 24 }, flat(SKIN.slate));
        label(name, FONT_MIN, { x: colX + (colW - nw) / 2 + 4, y: mateTop + mateH - 23, w: nw - 8, h: 22 }, SKIN.white);
        // 台詞泡泡＋笑臉
        if (p < landed) return;
        const cheer = kit.t(`cheer.${i + 1}`);
        const textW = Math.min(colW - 30, uxTextWidth(cheer, FONT_MIN) + 2);
        const pw = textW + 28;
        const px = colX + (colW - pw) / 2;
        const bubbleY = mateTop + 20 - hop;
        box({ x: px, y: bubbleY, w: pw, h: 28 }, flat(SKIN.white));
        out.push(...glyph('tail', { x: px + pw / 2 - 5, y: bubbleY + 27, w: 10, h: 6 }, SKIN.white));
        out.push(...glyph('faceHappy', { x: px + 4, y: bubbleY + 4, w: 20, h: 20 }, SKIN.coral));
        label(cheer, FONT_MIN, { x: px + 24, y: bubbleY + 3, w: textW, h: 22 }, SKIN.ink, undefined, 'left');
    });

    // 實際入帳的獎勵：節奏同統一領獎畫面，輪到時直接彈出數字（兩邊都沒有音效）
    if (input.rewardGranted) {
        const rw = (iw - 10) / 2;
        const card = (i: number, name: string, value: string, color: string, icon: 'int' | 'heart'): void => {
            const rxx = left + i * (rw + 10);
            box({ x: rxx, y: rewardTop, w: rw, h: rewardH }, { ...CARD, radius: 40 });
            box({ x: rxx + 8, y: rewardTop + 10, w: 40, h: 40 }, { fill: color, edge: SKIN.white, line: 5, radius: 999 });
            const g = { x: rxx + 16, y: rewardTop + 18, w: 24, h: 24 };
            if (icon === 'int') out.push(...glyph('int', g, SKIN.white, 0.11));
            else {
                const hx = g.x + g.w / 2;
                const hy = g.y + g.h / 2;
                shape(SKIN.white, [[hx, hy + 11, hx - 8, hy + 3, hx - 11, hy - 3, hx - 8, hy - 8, hx - 3, hy - 8, hx, hy - 4, hx + 3, hy - 8, hx + 8, hy - 8, hx + 11, hy - 3, hx + 8, hy + 3]]);
            }
            label(name, FONT_MIN, { x: rxx + 54, y: rewardTop + 3, w: rw - 60, h: 21 }, SKIN.dim, undefined, 'left');
            const pop = academyFestivalPopScale((p * ACADEMY_FESTIVAL_STAGE_MS) / 1000 - ACADEMY_FESTIVAL_GAIN_AT - i * ACADEMY_FESTIVAL_GAIN_STEP);
            if (pop > 0) label(`+${value}`, Math.round(28 * pop), { x: rxx + 54, y: rewardTop + 23, w: rw - 60, h: 36 }, color, SKIN.white, 'left');
        };
        card(0, kit.t('reward.knowledge'), String(input.result.reward.knowledgePoints), '#1f8fc4', 'int');
        card(1, kit.t('reward.affinity'), input.affinityText, '#e2557f', 'heart');
    }

    // 落地閃光
    if (flash > 0) out.push({ k: 'box', style: 'cover', paint: flat(`${theme.spotlight.flash}${hex2(flash * flash * 90)}`, 0), ...full });

    out.push({
        k: 'button', name: 'FestivalNext', action: 'next', style: 'gold', paint: BUTTON.green,
        label: kit.t('continue'), size: 24, x: left, y: btnTop, w: iw, h: BTN_H,
    });
    return out;
}
