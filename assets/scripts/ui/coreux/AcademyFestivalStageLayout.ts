// @spec-source → 學府手機版「風華祭勝利舞台」（樣稿 風華祭勝利舞台-樣稿-1224；月下舞台 A：超大滿月、藍絲幔、燈籠、花瓣與螢火）
/**
 * AcademyFestivalStageLayout — 風華祭前三名的頒獎舞台（直式與橫拿）（純 TS，不依賴 cc）。
 *
 * 背景、各圖層位置（設計稿座標換算成比例）、圖檔路徑、動態與配色全部讀
 * resources/data/academy-festival-stage.json；圖層沒給 path 就用向量佔位。換圖改座標只改 JSON。
 * 金、銀、銅共用同一座舞台，只換配色與稱號。progress 0～1 是一次性的進場（主角落地、全場一亮、
 * 同伴齊跳、數字累加）；idle 0～1 是進場後循環的待機（花瓣飄落、燈籠輕晃、同伴輪流跳）。
 * 同色的花瓣、金箔、燈籠零件都併在同一個向量節點，節點數不隨片數增加（手機記憶體）。
 * 獎勵數字直接用 contest 算好的值；本檔不發獎。
 */
import type { AcademyFestivalContestResult } from '../../core/systems/nurture/AcademyFestivalContest';
import themeRaw from '../../../resources/data/academy-festival-stage.json';
import { SKIN, flat, glyph } from './AcademyMobileSkin';
import { uxFitText, uxTextWidth, type UxFrame, type UxItem, type UxPaintSpec, type UxRect } from './UxDraw';

/** 循環動態（跟著 idle 0～1 走）：rotate＝擺幾度、scale＝放大幅度、alpha＝最淡透明度 */
export interface AcademyFestivalStageMotion {
    readonly rotate?: number;
    readonly scale?: number;
    readonly alpha?: number;
    readonly cycles?: number;
    readonly phase?: number;
}
/** 一個圖層：rect＝設計稿座標 [x,y,w,h]；path 空字串＝用佔位；paths＝前三名各用一張；anchor＝按寬等比縮放時的對位點 */
export interface AcademyFestivalStageLayer {
    readonly rect?: readonly number[];
    readonly path?: string;
    readonly paths?: readonly string[];
    readonly anchor?: readonly number[];
    readonly motion?: AcademyFestivalStageMotion;
    /** 圖上已經有名次數字 */
    readonly numbered?: boolean;
}
export type AcademyFestivalStageLayerName = keyof typeof themeRaw.layers;

/** 舞台外觀設定（換圖換色改座標只改 JSON） */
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

/** 按鈕最小高度（360×640 手機上仍有 60px） */
const BTN_MIN = 70;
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
    const cx = x + w / 2;
    const rank = input.result.rank;
    const theme = ACADEMY_FESTIVAL_STAGE_THEME;
    const medal = theme.medals[rank - 1] ?? theme.medals[0];
    const suffix = rank === 2 || rank === 3 ? String(rank) : '';
    const full = { x: 0, y: 0, w: f.w, h: f.h };

    const layer = (name: AcademyFestivalStageLayerName): AcademyFestivalStageLayer => theme.layers[name];
    const [canvasW = 1, canvasH = 1] = theme.canvas;
    /** 設計稿座標 → 畫面（寬高各自照比例）；minH＝高度下限，以中心往外長 */
    const rectOf = (name: AcademyFestivalStageLayerName, minH = 0): UxRect => {
        const [dx = 0, dy = 0, dw = 0, dh = 0] = layer(name).rect ?? [];
        const rh = Math.max(minH, (dh / canvasH) * f.h);
        return { x: (dx / canvasW) * f.w, y: ((dy + dh / 2) / canvasH) * f.h - rh / 2, w: (dw / canvasW) * f.w, h: rh };
    };
    /** 有 anchor 的圖層：照寬度等比縮放，圖不變形、貼邊的仍貼邊 */
    const artRect = (name: AcademyFestivalStageLayerName): UxRect => {
        const { anchor, rect } = layer(name);
        if (!anchor) return rectOf(name);
        const [dx = 0, dy = 0, dw = 0, dh = 0] = rect ?? [];
        const [ax = 0, ay = 0] = anchor;
        const k = f.w / canvasW;
        return { x: ((dx + ax * dw) / canvasW) * f.w - ax * dw * k, y: ((dy + ay * dh) / canvasH) * f.h - ay * dh * k, w: dw * k, h: dh * k };
    };
    const wave = (cycles: number, phase = 0): number => Math.sin((idle * cycles + phase) * Math.PI * 2);
    /** 依 motion 算這一格的位置、角度與透明度（旋轉繞 anchor 點） */
    const moved = (name: AcademyFestivalStageLayerName, r: UxRect): UxRect & { angle?: number; alpha?: number } => {
        const m = layer(name).motion;
        if (!m) return r;
        const t = wave(m.cycles ?? 1, m.phase);
        const [ax = 0.5, ay = 0.5] = layer(name).anchor ?? [];
        const grow = 1 + (m.scale ?? 0) * (0.5 + t / 2);
        const angle = (m.rotate ?? 0) * t;
        const px = r.x + r.w * ax;
        const py = r.y + r.h * ay;
        const ox = (0.5 - ax) * r.w * grow;
        const oy = (0.5 - ay) * r.h * grow;
        const a = (angle * Math.PI) / 180;
        const w2 = r.w * grow;
        const h2 = r.h * grow;
        return {
            x: px + ox * Math.cos(a) + oy * Math.sin(a) - w2 / 2,
            y: py - ox * Math.sin(a) + oy * Math.cos(a) - h2 / 2,
            w: w2, h: h2,
            ...(m.rotate ? { angle } : {}),
            ...(m.alpha !== undefined ? { alpha: m.alpha + (1 - m.alpha) * (0.5 + t / 2) } : {}),
        };
    };

    const champ = rectOf('champion');
    const feetY = champ.y + champ.h;
    const btnRect = rectOf('button', BTN_MIN);
    const btnTop = Math.min(btnRect.y, y + h - btnRect.h - 4);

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
    /** 圖層有給圖檔就畫圖（回 true），沒有回 false 讓呼叫端畫佔位 */
    const art = (name: AcademyFestivalStageLayerName, rect: UxRect = artRect(name)): boolean => {
        const path = layer(name).paths?.[rank - 1] || layer(name).path;
        if (path) out.push({ k: 'image', path, bright: 1, fit: 'contain', ...moved(name, rect) });
        return !!path;
    };
    const plate = (name: AcademyFestivalStageLayerName, rect: UxRect, edge: string = theme.plate.edge): void => {
        if (!art(name, rect)) box(rect, { fill: theme.plate.fill, edge, line: theme.plate.line, radius: theme.plate.radius });
    };

    const label = (text: string, size: number, rect: UxRect, tint: string = SKIN.ink, outline?: string, align: 'left' | 'center' = 'center'): void => {
        out.push({ k: 'text', text, size: fitLine(text, size, rect.w), color: 'ink', tint, bold: true, align, ...(outline ? { outline } : {}), ...rect });
    };
    const picture = (paths: string[], shadow: string, rect: UxRect): void => {
        out.push({ k: 'image', path: paths[0], ...(paths.length > 1 ? { alts: paths.slice(1) } : {}), shadowPath: shadow, bright: 1, fit: 'contain', ...rect });
    };

    /** 橫拿（寬大於高）：左主角與月、右稱號、同伴、獎勵、右下繼續鈕；圖檔與配色同直式 */
    const wideStage = (): UxItem[] => {
        out.push({ k: 'box', style: 'cover', ...full });
        out.push({ k: 'image', path: theme.background.path, bright: theme.background.bright, tint: theme.background.tint, ...full });
        if (theme.background.overlay) out.push({ k: 'box', style: 'cover', paint: flat(theme.background.overlay, 0), ...full });
        out.push({ k: 'image', path: '', bright: 1, action: 'next', ...full });
        const top = y + 4;
        const bottom = y + h - 4;
        const lx = x + 8;
        const lw = Math.round(w * 0.34);
        const rx = lx + lw + 12;
        const rw = x + w - 8 - rx;
        const feet = bottom - 56;
        const moonD = Math.min(lw * 1.1, feet - top);
        const moonBox = { x: lx + (lw - moonD) / 2, y: top, w: moonD, h: moonD };
        if (!art('moon', moonBox)) box(moonBox, flat(theme.moon.color));
        const silkH = f.h * 0.75;
        art('curtainLeft', { x: 0, y: 0, w: silkH * 200 / 960, h: silkH });
        art('curtainRight', { x: f.w - silkH * 200 / 960, y: 0, w: silkH * 200 / 960, h: silkH });
        art('platform', { x: lx, y: feet - 40, w: lw, h: lw * 340 / 720 });
        const landedAt = 0.3;
        const drop = span(p, 0, landedAt);
        const bob = p >= 1 ? Math.abs(Math.sin(idle * 8 * Math.PI)) * 3 : 0;
        picture(kit.studentPaths, kit.studentShadow, { x: lx, y: Math.max(0, top + 8 - (1 - drop * drop) * 30 - bob), w: lw, h: feet - top - 8 });
        const medalD = 64;
        const medalRect = { x: lx, y: top, w: medalD, h: medalD };
        const medalArt = art('badge', medalRect);
        if (!medalArt) box(medalRect, { fill: medal.pale, edge: medal.main, line: 6, radius: 999 });
        if (!medalArt || !layer('badge').numbered) label(String(rank), 26, medalRect, medal.deep);
        // 名牌：名字一行、名次與總分一行
        const nameBox = { x: lx + 4, y: bottom - 54, w: lw - 8, h: 54 };
        plate('nameplate', nameBox, medal.main);
        label(input.studentName, 18, { x: nameBox.x + 8, y: nameBox.y + 4, w: nameBox.w - 16, h: 24 }, theme.plate.text);
        const half = (nameBox.w - 16) / 2;
        label(kit.t('place', rank), FONT_MIN, { x: nameBox.x + 8, y: nameBox.y + 28, w: half, h: 22 }, theme.plate.dim);
        label(input.result.playerTotal.toFixed(1), 20, { x: nameBox.x + 8 + half, y: nameBox.y + 28, w: half, h: 22 }, medal.main);

        const titleText = kit.t(`title.stage${suffix}`);
        out.push({ k: 'text', text: titleText, size: fitLine(titleText, 32, rw - 8), color: 'cream', tint: theme.title.color, outline: theme.title.outline, font: theme.title.font, bold: true, align: 'center', x: rx, y: top, w: rw, h: 44 });
        const say = kit.t(`stage.line${suffix}`, input.studentName);
        const fit = uxFitText(say, rw - 8, 46, FONT_MIN, FONT_MIN);
        out.push({ k: 'text', text: say, size: fit.size, color: 'cream', tint: theme.say.color, outline: theme.say.outline, bold: true, wrap: true, align: 'center', valign: 'middle', x: rx + 4, y: top + 46, w: rw - 8, h: 46 });

        const btnH = 50;
        const cardH = 52;
        const btn = { x: rx + rw - 220, y: bottom - btnH, w: 220, h: btnH };
        const cardY = btn.y - 6 - cardH;
        const matesY = top + 96;
        const matesH = (input.rewardGranted ? cardY : btn.y) - 6 - matesY;
        const together = Math.sin(span(p, landedAt, 0.52) * Math.PI) * 10;
        const colW = rw / 3;
        const nameTop = matesY + matesH - 24;
        input.teammates.slice(0, 3).forEach((id, i) => {
            const hop = together + (p >= 1 ? Math.abs(Math.sin((idle * 6 + i / 3) * Math.PI)) * 5 : 0);
            const colX = rx + i * colW;
            picture(kit.npcPaths(id), kit.npcShadow, { x: colX + 10, y: matesY + 28 - hop, w: colW - 20, h: nameTop - matesY - 28 });
            const name = kit.nameOf(id);
            const nw = Math.min(colW - 4, Math.max(64, uxTextWidth(name, FONT_MIN) + 20));
            plate('mateName', { x: colX + (colW - nw) / 2, y: nameTop, w: nw, h: 24 });
            label(name, FONT_MIN, { x: colX + (colW - nw) / 2 + 4, y: nameTop + 1, w: nw - 8, h: 22 }, theme.plate.text);
            if (p < landedAt) return;
            const cheer = kit.t(`cheer.${i + 1}`);
            const textW = Math.min(colW - 30, uxTextWidth(cheer, FONT_MIN) + 2);
            const pw = textW + 28;
            const px = colX + (colW - pw) / 2;
            const bubbleY = matesY + 4 - hop / 2;
            box({ x: px, y: bubbleY, w: pw, h: 24 }, flat(theme.plate.fill));
            out.push(...glyph('faceHappy', { x: px + 4, y: bubbleY + 2, w: 20, h: 20 }, medal.main));
            label(cheer, FONT_MIN, { x: px + 24, y: bubbleY + 1, w: textW, h: 22 }, theme.plate.text, undefined, 'left');
        });

        if (input.rewardGranted) {
            const look = theme.card;
            const cw = (rw - 8) / 2;
            [[kit.t('reward.knowledge'), String(input.result.reward.knowledgePoints), look.knowledgeValue], [kit.t('reward.affinity'), input.affinityText, look.affinityValue]].forEach(([name, value, color], i) => {
                const r = { x: rx + i * (cw + 8), y: cardY, w: cw, h: cardH };
                box(r, { fill: look.fill, edge: look.edge, line: look.line, radius: look.radius });
                label(name, FONT_MIN, { x: r.x + 10, y: r.y + 3, w: cw - 20, h: 20 }, look.nameColor);
                const pop = academyFestivalPopScale((p * ACADEMY_FESTIVAL_STAGE_MS) / 1000 - ACADEMY_FESTIVAL_GAIN_AT - i * ACADEMY_FESTIVAL_GAIN_STEP);
                if (pop > 0) label(`+${value}`, Math.round(24 * pop), { x: r.x + 10, y: r.y + 22, w: cw - 20, h: 28 }, color);
            });
        }

        const flashAt = p < landedAt ? 0 : 1 - span(p, landedAt, 0.62);
        if (flashAt > 0) out.push({ k: 'box', style: 'cover', paint: flat(`${theme.spotlight.flash}${Math.round(flashAt * flashAt * 90).toString(16).padStart(2, '0')}`, 0), ...full });
        const skin = theme.button;
        const paint = art('button', btn)
            ? { fill: '#00000000', line: 0, radius: skin.radius, text: skin.text }
            : { fill: skin.fill, edge: skin.edge, line: skin.line, radius: skin.radius, text: skin.text };
        out.push({ k: 'button', name: 'FestivalNext', action: 'next', style: 'gold', paint, label: kit.t('continue'), size: 22, ...btn });
        return out;
    };
    if (f.w > f.h) return wideStage();

    // 夜景：背景壓暗偏藍 → 夜色罩
    out.push({ k: 'box', style: 'cover', ...full });
    out.push({ k: 'image', path: theme.background.path, bright: theme.background.bright, tint: theme.background.tint, ...full });
    if (theme.background.overlay) out.push({ k: 'box', style: 'cover', paint: flat(theme.background.overlay, 0), ...full });
    // 點畫面任何地方＝繼續鈕（動畫中先演完，演完就領獎收起）
    out.push({ k: 'image', path: '', bright: 1, action: 'next', ...full });

    // 月暈與超大滿月：主角正後方
    const moonR = artRect('moon');
    const moonX = moonR.x + moonR.w / 2;
    const moonY = moonR.y + moonR.h / 2;
    const moonD = Math.min(moonR.w, moonR.h);
    if (!art('moonGlow')) {
        const glow = Math.min(moonD * 1.14, f.w);
        box({ x: moonX - glow / 2, y: moonY - glow / 2, w: glow, h: glow }, flat(theme.moon.glow));
    }
    if (!art('moon')) box({ x: moonX - moonD / 2, y: moonY - moonD / 2, w: moonD, h: moonD }, flat(theme.moon.color));

    // 月光束：從月心灑到舞台，跟著月暈一起呼吸；落地那一下全場一亮
    const landed = 0.3;
    const flash = p < landed ? 0 : 1 - span(p, landed, 0.62);
    const hex2 = (v: number): string => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0');
    const beams: number[][] = [];
    for (let i = -2; i <= 2; i++) {
        const bx = cx + i * f.w * 0.17;
        const half = f.w * (0.045 - Math.abs(i) * 0.006);
        beams.push([moonX - 6, moonY, moonX + 6, moonY, bx + half, feetY + 30, bx - half, feetY + 30]);
    }
    shape(`${theme.spotlight.beam}${hex2(16 + wave(2) * 6 + flash * 36)}`, beams);

    // 藍絲幔：左右兩幅束起的長幔
    const { main: silk, dark: silkDark, light: silkLight, trim } = theme.curtain;
    (['curtainLeft', 'curtainRight'] as const).forEach((name, side) => {
        if (art(name)) return;
        const r = artRect(name);
        /** u＝0 貼畫面外緣、1＝幔最寬處；v＝由上到下 */
        const poly = (pts: number[]): number[] => pts.map((n, i) => (i % 2 ? r.y + n * r.h : side ? r.x + r.w - n * r.w : r.x + n * r.w));
        shape(silkDark, [poly([0, 0, 1, 0, 0.74, 0.34, 0.26, 0.57, 0.57, 0.78, 0.74, 0.96, 0, 1])]);
        shape(silk, [poly([0, 0, 0.61, 0, 0.39, 0.34, 0.13, 0.57, 0.26, 0.8, 0.35, 0.97, 0, 0.99])]);
        shape(silkLight, [poly([0.2, 0, 0.13, 0.34, 0.07, 0.56]), poly([0.78, 0, 0.59, 0.3, 0.24, 0.55])], 3);
        shape(trim, [poly([1, 0, 0.74, 0.34, 0.26, 0.57, 0.57, 0.78, 0.74, 0.96])], 2);
        shape(trim, [poly([0, 0.54, 0.3, 0.56, 0.3, 0.595, 0, 0.585])]);
    });

    // 燈籠：有圖就擺圖；佔位是一串三盞
    const glows: number[][] = [];
    const cords: number[][] = [];
    const bodies: number[][] = [];
    const ribs: number[][] = [];
    const caps: number[][] = [];
    (['lanternLeft', 'lanternRight', 'lanternSmall'] as const).forEach((name, side) => {
        if (art(name)) return;
        const area = artRect(name);
        const lx = area.x + area.w / 2;
        const sway = Math.sin((idle * 3 + side * 0.4) * Math.PI * 2) * 4;
        const cord = [lx, area.y];
        for (let n = 0; n < 3; n++) {
            const ly = area.y + area.h * (0.15 + n * 0.3);
            const dx = lx + sway * (0.5 + n * 0.35);
            const r = Math.min(area.w * 0.34, n === 1 ? 17 : 14);
            cord.push(dx, ly);
            glows.push(ellipse(dx, ly, r * 1.4, r * 1.35, 18));
            bodies.push(ellipse(dx, ly, r, r * 0.88, 18));
            ribs.push([dx - r * 0.4, ly - r * 0.78, dx - r * 0.62, ly, dx - r * 0.4, ly + r * 0.78], [dx + r * 0.4, ly - r * 0.78, dx + r * 0.62, ly, dx + r * 0.4, ly + r * 0.78]);
            caps.push([dx - r * 0.5, ly - r - 2, dx + r * 0.5, ly - r - 2, dx + r * 0.5, ly - r * 0.75, dx - r * 0.5, ly - r * 0.75]);
            caps.push([dx - r * 0.5, ly + r * 0.75, dx + r * 0.5, ly + r * 0.75, dx + r * 0.5, ly + r + 2, dx - r * 0.5, ly + r + 2]);
            if (n === 2) caps.push([dx - 2.5, ly + r, dx + 2.5, ly + r, dx + 5, ly + r + 16, dx - 5, ly + r + 16]);
        }
        cords.push(cord);
    });
    if (cords.length) {
        shape(theme.lanterns.cord, cords, 1.5);
        shape(theme.lanterns.glow, glows);
        shape(theme.lanterns.body, bodies);
        shape(theme.lanterns.rib, ribs, 1.5);
        shape(theme.lanterns.cap, caps);
    }

    // 舞台：有圖就一張；佔位是下層鼓台＋上層圓台＋台緣燈
    const stage = rectOf('platform');
    const low = { x: stage.x, y: feetY, w: stage.w, h: stage.h * 0.37 };
    const up = { x: stage.x + stage.w * 0.21, y: feetY - stage.h * 0.09, w: stage.w * 0.58, h: stage.h * 0.27 };
    const drum = (r: UxRect, side: string, top: string, rim: string): void => {
        const drx = r.w / 2;
        const dry = r.h * 0.32;
        const depth = r.h - dry * 2;
        const dcx = r.x + drx;
        const dy = r.y + dry;
        const wall = [dcx - drx, dy];
        for (let i = 0; i <= 14; i++) {
            const a = Math.PI - (i / 14) * Math.PI;
            wall.push(dcx + drx * Math.cos(a), dy + depth + dry * Math.sin(a));
        }
        wall.push(dcx + drx, dy);
        shape(side, [wall]);
        shape(rim, [ellipse(dcx, dy, drx, dry, 32)]);
        shape(top, [ellipse(dcx, dy, drx - 4, dry - 3, 32)]);
    };
    if (!art('platform')) {
        drum(low, theme.platform.side, theme.platform.top, medal.main);
        const lamps: number[][] = [];
        const lrx = low.w / 2;
        const lry = low.h * 0.32;
        for (let i = 0; i < 11; i++) {
            const a = Math.PI * (0.06 + (i / 10) * 0.88);
            const tw = 3.2 + Math.sin((idle * 6 + i * 0.5) * Math.PI) ** 2 * 1.4 + flash * 1.6;
            lamps.push(ellipse(low.x + lrx + (lrx - 2) * Math.cos(a), low.y + lry * (1 + Math.sin(a)) + 3, tw, tw, 8));
        }
        shape(theme.platform.lamp, lamps);
        drum(up, theme.platform.upperSide, theme.platform.upperTop, medal.main);
    }
    shape('#0b253d40', [ellipse(cx, feetY, up.w * 0.3, 10)]);

    // 落花（銀＋金）：成對錯開半個畫面，一輪落半屏剛好接上；避開字與卡片
    const k = f.w / canvasW;
    const petals: number[][][] = [[], []];
    const fall = p * 0.16 + idle * 0.5;
    for (let n = 0; n < theme.petals.count * 2; n++) {
        const i = n >> 1;
        const size = (13 + noise(i, 5) ** 2 * 28) * k * 0.045;
        const py = frac(noise(i, 1) + (n % 2) * 0.5 + fall) * f.h;
        const px = noise(i, 2) * f.w + wave(2, noise(i, 3)) * 15 * k;
        const dx = px / k;
        const dy = (py / f.h) * canvasH;
        if (theme.petals.exclude.some(([x0 = 0, y0 = 0, x1 = 0, y1 = 0]) => dx > x0 && dx < x1 && dy > y0 && dy < y1)) continue;
        const a = (noise(i, 4) + idle * (i % 3 + 1)) * Math.PI * 2;
        const c = Math.cos(a) * size;
        const s = Math.sin(a) * size;
        const pts = [-7, 0, -3, -4, 3, -4.5, 7, -1.5, 5, 0, 7, 1.5, 3, 4.5, -3, 4];
        const res: number[] = [];
        for (let j = 0; j < pts.length; j += 2) res.push(px + pts[j] * c - pts[j + 1] * s, py + pts[j] * s + pts[j + 1] * c);
        petals[noise(i, 6) < theme.petals.goldRatio ? 1 : 0].push(res);
    }
    shape(theme.petals.colors[0], petals[0]);
    shape(theme.petals.colors[1], petals[1]);
    // 螢火：分三組明滅
    const [fx0 = 0, fy0 = 0, fx1 = 0, fy1 = 0] = theme.fireflies.region;
    for (let g = 0; g < 3; g++) {
        const dots: number[][] = [];
        for (let i = g; i < theme.fireflies.count; i += 3) {
            const px = (fx0 + noise(i, 7) * (fx1 - fx0) + wave(1, noise(i, 8)) * 20) * k;
            const py = ((fy0 + noise(i, 9) * (fy1 - fy0) + wave(1, noise(i, 10)) * 20) / canvasH) * f.h;
            const r = 1.2 + noise(i, 11) * 1.4;
            dots.push(ellipse(px, py, r, r, 8));
        }
        shape(`${theme.fireflies.color}${hex2(165 + wave(g + 2, g / 3) * 89)}`, dots);
    }

    // 稱號：月白淡金書法字（字走翻譯鍵，不畫死在圖上）
    art('titleArt');
    const titleRect = rectOf('title');
    titleRect.y = Math.max(titleRect.y, y + 2);
    const titleText = kit.t(`title.stage${suffix}`);
    out.push({ k: 'text', text: titleText, size: fitLine(titleText, theme.title.size, titleRect.w - 8), color: 'cream', tint: theme.title.color, outline: theme.title.outline, font: theme.title.font, bold: true, align: 'center', ...titleRect });

    // 一句賀詞（長語言最多兩行）；一行放得下時兩側加細線
    const sayRect = rectOf('say', 47);
    const say = kit.t(`stage.line${suffix}`, input.studentName);
    const fit = uxFitText(say, sayRect.w - 8, sayRect.h, FONT_MIN, FONT_MIN);
    const oneLine = fit.height < FONT_MIN * 2;
    if (!art('say', sayRect) && oneLine) {
        const reach = cx - uxTextWidth(say, fit.size) / 2 - 10;
        const lineY = sayRect.y + 14;
        if (reach > 30) {
            shape(theme.say.line, [[20, lineY, reach, lineY], [f.w - reach, lineY, f.w - 20, lineY]], 1);
            shape(theme.say.line, [ellipse(20, lineY, 2.5, 2.5, 8), ellipse(f.w - 20, lineY, 2.5, 2.5, 8)]);
        }
    }
    out.push({ k: 'text', text: say, size: fit.size, color: 'cream', tint: theme.say.color, outline: theme.say.outline, bold: true, wrap: true, align: 'center', valign: 'top', x: sayRect.x + 4, y: sayRect.y, w: sayRect.w - 8, h: oneLine ? 28 : sayRect.h });

    // 主角：由上落下、落地壓一下
    const drop = span(p, 0, landed);
    const squash = Math.sin(span(p, landed, 0.42) * Math.PI);
    const bob = p >= 1 ? Math.abs(Math.sin(idle * 8 * Math.PI)) * 4 : 0;
    const ch = champ.h * (1 - squash * 0.06);
    const cw = champ.w * (1 + squash * 0.06);
    const cyTop = feetY + 4 - ch - (1 - drop * drop) * 90 - bob;
    picture(kit.studentPaths, kit.studentShadow, { x: champ.x + (champ.w - cw) / 2, y: Math.max(0, cyTop), w: cw, h: ch });

    // 名次徽章：彈出；圖上沒數字時才另外寫
    const t = (p * ACADEMY_FESTIVAL_STAGE_MS) / 1000 - 0.9;
    const scale = Math.max(0.3, academyFestivalPopScale(t * 0.6));
    const badge = artRect('badge');
    const mcx = badge.x + badge.w / 2;
    const mcy = badge.y + badge.h / 2;
    const medalArt = art('badge', { x: mcx - (badge.w * scale) / 2, y: mcy - (badge.h * scale) / 2, w: badge.w * scale, h: badge.h * scale });
    /** 佔位徽章含桂葉約是圓半徑的 2.8 倍 */
    const mr = (Math.min(badge.w, badge.h) / 2.8) * scale;
    if (!medalArt) {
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
    }
    if (!medalArt || !layer('badge').numbered) label(String(rank), Math.round(30 * Math.min(1.2, scale)), { x: mcx - mr, y: mcy - mr, w: mr * 2, h: mr * 2 }, medal.deep);
    const score = rectOf('scorePlate', 56);
    plate('scorePlate', score);
    label(kit.t('place', rank), FONT_MIN, { x: score.x + 4, y: score.y + score.h / 2 - 24, w: score.w - 8, h: 22 }, theme.plate.dim);
    label(input.result.playerTotal.toFixed(1), 22, { x: score.x + 4, y: score.y + score.h / 2 - 1, w: score.w - 8, h: 27 }, medal.main);

    // 主角名牌
    const nameRect = rectOf('nameplate', 30);
    const nameW = Math.min(nameRect.w, Math.max(140, uxTextWidth(input.studentName, 20) + 40));
    const nameBox = { x: nameRect.x + (nameRect.w - nameW) / 2, y: nameRect.y, w: nameW, h: nameRect.h };
    plate('nameplate', nameBox, medal.main);
    label(input.studentName, 20, { x: nameBox.x + 10, y: nameBox.y + (nameBox.h - 28) / 2, w: nameW - 20, h: 28 }, theme.plate.text);

    // 同伴歡呼：落地瞬間齊跳一次，之後輪流小跳
    const together = Math.sin(span(p, landed, 0.52) * Math.PI) * 22;
    const mates = rectOf('mates');
    const colW = mates.w / 3;
    const nameTop = mates.y + mates.h - 24;
    input.teammates.slice(0, 3).forEach((id, i) => {
        const hop = together + (p >= 1 ? Math.abs(Math.sin((idle * 6 + i / 3) * Math.PI)) * 9 : 0);
        const colX = mates.x + i * colW;
        const imgY = mates.y + 32 - hop;
        shape('#0b253d40', [ellipse(colX + colW / 2, nameTop, 26 - hop * 0.3, 6, 14)]);
        picture(kit.npcPaths(id), kit.npcShadow, { x: colX + 14, y: imgY, w: colW - 28, h: mates.h - 50 });
        const name = kit.nameOf(id);
        const nw = Math.min(colW - 4, Math.max(64, uxTextWidth(name, FONT_MIN) + 20));
        plate('mateName', { x: colX + (colW - nw) / 2, y: nameTop, w: nw, h: 24 });
        label(name, FONT_MIN, { x: colX + (colW - nw) / 2 + 4, y: nameTop + 1, w: nw - 8, h: 22 }, theme.plate.text);
        // 台詞泡泡＋笑臉
        if (p < landed) return;
        const cheer = kit.t(`cheer.${i + 1}`);
        const textW = Math.min(colW - 30, uxTextWidth(cheer, FONT_MIN) + 2);
        const pw = textW + 28;
        const px = colX + (colW - pw) / 2;
        const bubbleY = mates.y + 2 - hop;
        if (!art('bubble', { x: px, y: bubbleY, w: pw, h: 33 })) {
            box({ x: px, y: bubbleY, w: pw, h: 28 }, flat(theme.plate.fill));
            out.push(...glyph('tail', { x: px + pw / 2 - 5, y: bubbleY + 27, w: 10, h: 6 }, theme.plate.fill));
        }
        out.push(...glyph('faceHappy', { x: px + 4, y: bubbleY + 4, w: 20, h: 20 }, medal.main));
        label(cheer, FONT_MIN, { x: px + 24, y: bubbleY + 3, w: textW, h: 22 }, theme.plate.text, undefined, 'left');
    });

    // 實際入帳的獎勵：節奏同統一領獎畫面，輪到時直接彈出數字（兩邊都沒有音效）
    if (input.rewardGranted) {
        const look = theme.card;
        const card = (i: number, layerName: 'rewardKnowledge' | 'rewardAffinity', name: string, value: string, color: string, iconFill: string, icon: 'int' | 'heart'): void => {
            const r = rectOf(layerName, 56);
            const mid = r.y + r.h / 2;
            if (!art(layerName, r)) box(r, { fill: look.fill, edge: look.edge, line: look.line, radius: look.radius });
            box({ x: r.x + 8, y: mid - 20, w: 40, h: 40 }, { fill: iconFill, edge: look.edge, line: 3, radius: 999 });
            const g = { x: r.x + 16, y: mid - 12, w: 24, h: 24 };
            if (icon === 'int') out.push(...glyph('int', g, SKIN.white, 0.11));
            else {
                const hx = g.x + g.w / 2;
                const hy = g.y + g.h / 2;
                shape(SKIN.white, [[hx, hy + 11, hx - 8, hy + 3, hx - 11, hy - 3, hx - 8, hy - 8, hx - 3, hy - 8, hx, hy - 4, hx + 3, hy - 8, hx + 8, hy - 8, hx + 11, hy - 3, hx + 8, hy + 3]]);
            }
            label(name, FONT_MIN, { x: r.x + 54, y: mid - 27, w: r.w - 60, h: 21 }, look.nameColor, undefined, 'left');
            const pop = academyFestivalPopScale((p * ACADEMY_FESTIVAL_STAGE_MS) / 1000 - ACADEMY_FESTIVAL_GAIN_AT - i * ACADEMY_FESTIVAL_GAIN_STEP);
            if (pop > 0) label(`+${value}`, Math.round(28 * pop), { x: r.x + 54, y: mid - 6, w: r.w - 60, h: 33 }, color, undefined, 'left');
        };
        card(0, 'rewardKnowledge', kit.t('reward.knowledge'), String(input.result.reward.knowledgePoints), look.knowledgeValue, look.knowledgeIcon, 'int');
        card(1, 'rewardAffinity', kit.t('reward.affinity'), input.affinityText, look.affinityValue, look.affinityIcon, 'heart');
    }

    // 落地閃光
    if (flash > 0) out.push({ k: 'box', style: 'cover', paint: flat(`${theme.spotlight.flash}${hex2(flash * flash * 90)}`, 0), ...full });

    art('foreground');
    const btn = { x: btnRect.x, y: btnTop, w: btnRect.w, h: btnRect.h };
    const skin = theme.button;
    // 有按鈕圖時底色透明，只留字
    const paint = art('button', btn)
        ? { fill: '#00000000', line: 0, radius: skin.radius, text: skin.text }
        : { fill: skin.fill, edge: skin.edge, line: skin.line, radius: skin.radius, text: skin.text };
    out.push({ k: 'button', name: 'FestivalNext', action: 'next', style: 'gold', paint, label: kit.t('continue'), size: 24, ...btn });
    return out;
}
