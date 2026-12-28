// @spec-source → 戰果頁新版型（PROG-2-12455），設計圖 core-ux6 橫式／直式 18～20
/**
 * BattleResultLayout — 戰果（打贏／沒打贏）與戰報三頁排版（純 TS）。
 * 直屏由下往上排：按鈕、帶回來的東西、經驗列、說話卡，剩下的上方給主將大圖；橫屏左邊主將、右邊資訊。
 * 主將大圖與標題一律在安全區內，390×844 不裁切；排不下時先減少經驗列數，不縮到看不見。
 * Unity 對照：等同兩份 RectTransform 佈局，輸出給 UxPainter 畫。
 */
import type { BattleResultView, ResultRewardView } from './BattleResultModel';
import type { BattleResultT } from './BattleResultText';
import { UX_LINE, UX_MIN, uxBackdrop, uxFitText, uxFrame, uxHeader, uxHero, uxLineCount, uxSay, uxTextWidth, type UxFrame, type UxInsets, type UxItem, type UxRect } from './UxDraw';

export const BATTLE_RESULT_BG = 'life/scenes/mil_arena';
/** 尊爵寶藍面板；用這個外框的方框會另外套共用金框（PremiumResultSkin） */
export const RESULT_PANEL_PAINT = { fill: '#1f4a94', edge: '#c9b36a', line: 3, radius: 16 } as const;
/** 面板裡的列 */
const RESULT_ROW_PAINT = { fill: '#173b7a', edge: '#4d6fae', line: 2, radius: 12 } as const;
/** 獎勵格一排四個；最多兩排，多的併進最後一格之後不再顯示（結算端已限制可見格數） */
const REWARD_COLS = 4;
const REWARD_ROWS_MAX = 2;

/** list＝明細頁可捲動清單的範圍（邏輯座標），只有明細頁才有 */
type Screen = { frame: UxFrame; items: UxItem[]; list?: UxRect };

const sizes = (p: boolean) => ({
    pad: p ? 12 : 28, gap: p ? 8 : 16, btnH: p ? 62 : 126,
    head: p ? 17 : 36, headH: p ? 26 : 56, body: p ? 15 : 33, small: p ? 13 : 29, big: p ? 20 : 44,
    rowH: p ? 50 : 92, cellH: p ? 84 : 150, line: p ? 22 : 44,
});

function panel(out: UxItem[], r: UxRect, head: string, p: boolean, style: 'row' | 'rowOn' = 'row'): void {
    const z = sizes(p);
    out.push({ k: 'box', style, paint: RESULT_PANEL_PAINT, ...r });
    out.push({ k: 'text', text: head, size: z.head, bold: true, color: 'hi', x: r.x + z.pad, y: r.y + (p ? 4 : 6), w: r.w - z.pad * 2, h: z.headH - (p ? 4 : 6) });
}

/** 一段會換行的字：放得下才回傳高度 */
function paragraph(out: UxItem[], text: string, r: { x: number; y: number; w: number }, p: boolean, color: 'cream' | 'dim' = 'cream', size?: number): number {
    const z = sizes(p);
    const fit = uxFitText(text, r.w, 9999, size ?? z.body, size ?? z.body);
    out.push({ k: 'text', text, size: fit.size, color, wrap: true, valign: 'top', x: r.x, y: r.y, w: r.w, h: fit.height });
    return fit.height;
}

function paragraphHeight(text: string, width: number, size: number): number {
    return Math.ceil(uxLineCount(text, size, width) * size * UX_LINE);
}

function buttons(f: UxFrame, out: UxItem[], r: UxRect, view: BattleResultView, t: BattleResultT): void {
    const p = f.portrait;
    const gap = p ? 8 : 16;
    const size = p ? 18 : 40;
    const lose = view.outcome !== 'win';
    // 贏：戰報、再打一場、回大廳（金）；沒打贏：戰報、回大廳、再打一場（金）
    const list: { name: string; action: string; label: string; gold: boolean; disabled?: boolean; weight: number }[] = [
        { name: 'BtnResultReport', action: 'report', label: t('ui.bresult.btn.report'), gold: false, weight: 0.7 },
    ];
    if (view.details.length > 0) list.push({ name: 'BtnResultDetails', action: 'details', label: view.detailsText.button, gold: false, weight: 0.7 });
    const retry = { name: 'BtnResultRetry', action: 'retry', label: t('ui.bresult.btn.retry'), gold: lose, disabled: !view.replayAllowed, weight: 1 };
    // 打贏的回大廳寫「繼續」；沒打贏寫「回大廳整備」（大廳可調整編隊，沒有直達編隊的路徑）
    const lobby = { name: 'BtnResultLobby', action: 'lobby', label: t(lose ? 'ui.bresult.btn.prepare' : 'ui.bresult.btn.continue'), gold: !lose, weight: 1.3 };
    if (view.replayAllowed) list.push(...(lose ? [lobby, { ...retry, weight: 1.3 }] : [retry, lobby]));
    else list.push({ ...lobby, gold: true });
    const total = list.reduce((s, b) => s + b.weight, 0);
    const room = r.w - gap * (list.length - 1);
    let x = r.x;
    for (const b of list) {
        const w = (room * b.weight) / total;
        out.push({ k: 'button', name: b.name, action: b.action, style: b.gold ? 'gold' : 'dark', label: b.label, size, disabled: b.disabled, x, y: r.y, w, h: r.h });
        x += w + gap;
    }
}

function expRows(out: UxItem[], view: BattleResultView, r: UxRect, rowH: number, p: boolean): void {
    const z = sizes(p);
    view.exp.forEach((e, i) => {
        const y = r.y + i * (rowH + z.gap / 2);
        const head = Math.min(rowH - 6, p ? 40 : 76);
        const gainW = p ? 96 : 250;
        const nameX = r.x + head + 10;
        const badgeW = e.badge ? Math.ceil(uxTextWidth(e.badge, z.small)) + (p ? 14 : 30) : 0;
        const nameW = Math.ceil(uxTextWidth(e.name, z.body)) + 4;
        const lvX = nameX + nameW + 8;
        out.push({ k: 'box', style: 'row', paint: RESULT_ROW_PAINT, x: r.x, y, w: r.w, h: rowH });
        out.push({ k: 'head', id: e.id, x: r.x + 4, y: y + (rowH - head) / 2, w: head, h: head });
        out.push({ k: 'text', text: e.name, size: z.body, bold: true, color: 'cream', x: nameX, y: y + 3, w: nameW, h: rowH * 0.5 });
        out.push({ k: 'text', text: e.level, size: z.small, color: 'dim', x: lvX, y: y + 3, w: Math.ceil(uxTextWidth(e.level, z.small)) + 4, h: rowH * 0.5 });
        if (e.badge) out.push({ k: 'box', style: 'tag', x: lvX + Math.ceil(uxTextWidth(e.level, z.small)) + 12, y: y + 5, w: badgeW, h: rowH * 0.42 }, { k: 'text', text: e.badge, size: z.small, color: 'hi', bold: true, align: 'center', x: lvX + Math.ceil(uxTextWidth(e.level, z.small)) + 12, y: y + 5, w: badgeW, h: rowH * 0.42 });
        out.push({ k: 'text', text: e.gain, size: z.body, bold: true, color: 'hi', align: 'right', x: r.x + r.w - gainW - 8, y: y + 3, w: gainW, h: rowH * 0.5 });
        const barX = nameX;
        const barW = r.w - head - 22;
        out.push({ k: 'box', style: 'bar', x: barX, y: y + rowH - (p ? 13 : 22), w: barW, h: p ? 7 : 12 });
        if (e.bar > 0) out.push({ k: 'box', style: 'barFill', x: barX, y: y + rowH - (p ? 13 : 22), w: Math.max(p ? 7 : 12, barW * e.bar), h: p ? 7 : 12 });
    });
}

/** 首功武將卡高度：兩行字（名字、勝因句換行）加上下留白 */
function causeHeight(view: BattleResultView, w: number, size: number): number {
    if (!view.cardHead) return 0;
    return 8 + size * 1.3 + paragraphHeight(view.cardLine ?? '', w - 20, size) + 8;
}

/** 勝因卡：一個框，上行卡頭（首功武將名字，或「這場的勝因」），下行一句主因 */
function causeCard(out: UxItem[], view: BattleResultView, r: UxRect, size: number): void {
    out.push({ k: 'box', style: 'rowOn', paint: RESULT_PANEL_PAINT, x: r.x, y: r.y, w: r.w, h: r.h });
    const head = size * 1.3;
    out.push({ k: 'text', text: view.cardHead ?? '', size, bold: true, color: 'hi', x: r.x + 10, y: r.y + 8, w: r.w - 20, h: head });
    out.push({ k: 'text', text: view.cardLine ?? '', size, color: 'cream', wrap: true, x: r.x + 10, y: r.y + 8 + head, w: r.w - 20, h: r.h - 16 - head });
}

function rewardCells(out: UxItem[], rewards: readonly ResultRewardView[], r: UxRect, p: boolean): void {
    const z = sizes(p);
    const list = rewards.slice(0, REWARD_COLS * REWARD_ROWS_MAX);
    const rows = Math.ceil(list.length / REWARD_COLS);
    const cellW = (r.w - z.gap * (REWARD_COLS - 1)) / REWARD_COLS;
    const cellH = (r.h - z.gap * (rows - 1)) / rows;
    list.forEach((c, i) => {
        const x = r.x + (i % REWARD_COLS) * (cellW + z.gap);
        const y = r.y + Math.floor(i / REWARD_COLS) * (cellH + z.gap);
        const lh = z.small * 1.3;
        const vh = z.big * 1.2;
        const y0 = y + (cellH - lh * 2 - vh) / 2;
        out.push({ k: 'box', style: 'rowOn', paint: RESULT_PANEL_PAINT, x, y, w: cellW, h: cellH });
        out.push({ k: 'text', text: c.label, size: z.small, color: 'dim', align: 'center', x: x + 4, y: y0, w: cellW - 8, h: lh });
        out.push({ k: 'text', text: c.value, size: Math.min(z.big, Math.floor((cellW - 8) / Math.max(1, uxTextWidth(c.value, 1)))), bold: true, color: 'hi', align: 'center', x: x + 4, y: y0 + lh, w: cellW - 8, h: vh });
        out.push({ k: 'text', text: c.dest, size: z.small, color: 'cream', align: 'center', x: x + 4, y: y0 + lh + vh, w: cellW - 8, h: lh });
    });
}

/** 標題與三顆星疊在主將大圖上方（橫屏在左上、直屏置中） */
function titleBlock(f: UxFrame, out: UxItem[], view: BattleResultView, x: number, y: number, w: number): number {
    const p = f.portrait;
    const align = p ? 'center' : 'left';
    const size = p ? 38 : 92;
    const h = Math.ceil(size * 1.25);
    out.push({ k: 'text', text: view.title, size, bold: true, color: 'hi', align, x, y, w, h });
    let used = h;
    if (view.stars.length > 0) {
        const star = p ? 30 : 70;
        const total = star * 3;
        const sx = p ? x + (w - total) / 2 : x + 6;
        view.stars.forEach((on, i) => out.push({ k: 'text', text: '★', size: star, bold: true, color: on ? 'hi' : 'dim', align: 'center', x: sx + i * star, y: y + h, w: star, h: Math.ceil(star * 1.2) }));
        used += Math.ceil(star * 1.2);
        if (view.starHint) {
            const hs = p ? 13 : 20;
            const hh = paragraphHeight(view.starHint, w, hs);
            out.push({ k: 'text', text: view.starHint, size: hs, color: 'dim', align, x, y: y + used, w, h: hh });
            used += hh;
        }
    }
    return used;
}

function mainPortrait(f: UxFrame, out: UxItem[], view: BattleResultView, t: BattleResultT): void {
    const z = sizes(true);
    const { x, y, w, h } = f.safe;
    const left = x + z.pad;
    const inner = w - z.pad * 2;
    const bottom = y + h - 10;
    const btnY = bottom - z.btnH;
    buttons(f, out, { x: left, y: btnY, w: inner, h: z.btnH }, view, t);
    let cursor = btnY - z.gap;

    // 說話卡
    const sayH = view.talk ? 74 : 0;
    const win = view.outcome === 'win';
    const stack: (() => void)[] = [];
    let used = 0;
    const heroMin = 200;
    const top = y + 8;
    const titleH = 38 * 1.25 + (view.stars.length ? 36 : 0) + (view.starHint ? paragraphHeight(view.starHint, inner, 13) : 0);

    // 面板高度（由下往上）
    const panels: { h: number; draw: (r: UxRect) => void }[] = [];
    if (win) {
        const rows = Math.max(1, Math.ceil(Math.min(view.rewards.length, 6) / REWARD_COLS));
        const rewardsH = view.rewards.length === 0 ? z.headH + 30 : z.headH + rows * z.cellH + (rows - 1) * z.gap + 10;
        panels.push({ h: rewardsH, draw: (r) => {
            panel(out, r, view.rewardsHead, true);
            if (view.rewards.length === 0) out.push({ k: 'text', text: view.rewardsNone, size: z.small, color: 'dim', x: r.x + z.pad, y: r.y + z.headH, w: r.w - z.pad * 2, h: 22 });
            else rewardCells(out, view.rewards, { x: r.x + 6, y: r.y + z.headH, w: r.w - 12, h: r.h - z.headH - 8 }, true);
        } });
    }
    if (win && view.cardHead) {
        const ch = causeHeight(view, inner, z.small);
        panels.push({ h: ch, draw: (r) => causeCard(out, view, r, z.small) });
    }
    const avail = (n: number): number => cursor - top - titleH - sayH - n - z.gap * (panels.length + 2);
    let consumed = panels.reduce((s, q) => s + q.h, 0);
    if (win) {
        // 經驗列：先放 3 列，主將空間不夠就減
        let rowsN = Math.min(view.exp.length, 3);
        const more = view.expMore ? 20 : 0;
        while (rowsN > 1 && avail(consumed + z.headH + rowsN * (z.rowH + 4) + more) < heroMin) rowsN--;
        view.exp.splice(rowsN);
        const expH = z.headH + (rowsN > 0 ? rowsN * (z.rowH + 4) : 0) + more + 8;
        panels.push({ h: expH, draw: (r) => {
            panel(out, r, view.expHead, true);
            expRows(out, view, { x: r.x + 6, y: r.y + z.headH, w: r.w - 12, h: 0 }, z.rowH, true);
            if (view.expMore) out.push({ k: 'text', text: view.expMore, size: z.small, color: 'dim', x: r.x + z.pad, y: r.y + r.h - 26, w: r.w - z.pad * 2, h: 20 });
        } });
        consumed += expH;
    } else {
        const blocks: { head: string; lines: string[]; kind: 'text' | 'keep' }[] = [
            { head: view.howHead, lines: view.howToWin, kind: 'text' },
            { head: view.whereHead, lines: view.whereLost, kind: 'text' },
            { head: view.keepHead, lines: view.keep.map((k) => `${k.label}\t${k.value}`), kind: 'keep' },
        ];
        for (const b of blocks.reverse()) {
            if (b.lines.length === 0) continue;
            const bodyH = b.kind === 'text' ? b.lines.reduce((s, l) => s + paragraphHeight(l, inner - z.pad * 2, z.body) + 2, 0) : b.lines.length * 28;
            const ph = z.headH + bodyH + 10;
            panels.push({ h: ph, draw: (r) => {
                panel(out, r, b.head, true);
                let yy = r.y + z.headH;
                for (const l of b.lines) {
                    if (b.kind === 'text') yy += paragraph(out, l, { x: r.x + z.pad, y: yy, w: r.w - z.pad * 2 }, true) + 2;
                    else {
                        const [k, v] = l.split('\t');
                        const vw = Math.ceil(uxTextWidth(v, z.body)) + 6;
                        out.push({ k: 'text', text: k, size: z.body, color: 'cream', x: r.x + z.pad, y: yy, w: r.w - z.pad * 2 - vw, h: 24 });
                        out.push({ k: 'text', text: v, size: z.body, bold: true, color: 'hi', align: 'right', x: r.x + r.w - z.pad - vw, y: yy, w: vw, h: 24 });
                        yy += 28;
                    }
                }
            } });
            consumed += ph;
        }
    }
    void stack; void used;
    // 由下往上擺：panels 陣列已是由下往上順序（贏：獎勵→經驗；輸：保留→輸在哪→怎麼贏）
    for (const q of panels) {
        cursor -= q.h;
        q.draw({ x: left, y: cursor, w: inner, h: q.h });
        cursor -= z.gap;
    }
    if (view.talk) {
        cursor -= sayH - z.gap + 0;
        uxSay(f, out, { x: left, y: cursor, w: inner, h: sayH }, view.talk.name, view.talk.line);
        cursor -= z.gap;
    }
    // 主將大圖：標題底下到說話卡之間，腳底對齊說話卡；高度不超過可用空間，所以不裁切
    const heroTop = top + titleH;
    const heroH = Math.max(0, cursor - heroTop + (view.talk ? 24 : 0));
    if (view.heroId && heroH > 0) out.push(uxHero(view.heroId, x + w / 2, heroTop + heroH, heroH));
    titleBlock(f, out, view, left, top, inner);
}

function mainLandscape(f: UxFrame, out: UxItem[], view: BattleResultView, t: BattleResultT): void {
    const z = sizes(false);
    const { x, y, w, h } = f.safe;
    const bottom = y + h - 24;
    const leftW = w * 0.38;
    const colX = x + leftW + 20;
    const colW = x + w - z.pad - colX;
    const top = y + 24;
    // 左：主將大圖、標題、說話卡
    const sayH = view.talk ? 190 : 0;
    const heroH = bottom - top - 40;
    if (view.heroId) out.push(uxHero(view.heroId, x + leftW / 2 + 20, top + 40 + heroH, Math.min(heroH, leftW * 1.5)));
    titleBlock(f, out, view, x + z.pad + 10, top, leftW - 20);
    if (view.talk) uxSay(f, out, { x: x + z.pad, y: bottom - sayH, w: leftW - 20, h: sayH }, view.talk.name, view.talk.line);
    // 右：按鈕在最下，資訊往上
    const btnY = bottom - z.btnH;
    buttons(f, out, { x: colX, y: btnY, w: colW, h: z.btnH }, view, t);
    let cursor = btnY - z.gap;
    if (view.outcome === 'win') {
        const rows = Math.max(1, Math.ceil(Math.min(view.rewards.length, 8) / REWARD_COLS));
        const cellH = 132;
        const rewardsH = view.rewards.length === 0 ? z.headH + 60 : z.headH + rows * cellH + (rows - 1) * z.gap + 14;
        cursor -= rewardsH;
        const r = { x: colX, y: cursor, w: colW, h: rewardsH };
        panel(out, r, view.rewardsHead, false);
        if (view.rewards.length === 0) out.push({ k: 'text', text: view.rewardsNone, size: z.small, color: 'dim', x: r.x + z.pad, y: r.y + z.headH, w: r.w - z.pad * 2, h: 40 });
        else rewardCells(out, view.rewards, { x: r.x + 10, y: r.y + z.headH, w: r.w - 20, h: r.h - z.headH - 12 }, false);
        cursor -= z.gap;
        if (view.cardHead) {
            const ch = causeHeight(view, colW, z.small);
            cursor -= ch;
            causeCard(out, view, { x: colX, y: cursor, w: colW, h: ch }, z.small);
            cursor -= z.gap;
        }
        const more = view.expMore ? 40 : 0;
        const availH = cursor - top - z.headH - more - 14;
        const rowsN = Math.max(1, Math.min(view.exp.length, Math.floor(availH / (z.rowH + 8))));
        view.exp.splice(rowsN);
        const expH = z.headH + rowsN * (z.rowH + 8) + more + 14;
        const er = { x: colX, y: cursor - expH, w: colW, h: expH };
        panel(out, er, view.expHead, false);
        expRows(out, view, { x: er.x + 10, y: er.y + z.headH, w: er.w - 20, h: 0 }, z.rowH, false);
        if (view.expMore) out.push({ k: 'text', text: view.expMore, size: z.small, color: 'dim', x: er.x + z.pad, y: er.y + er.h - 46, w: er.w - z.pad * 2, h: 38 });
    } else {
        const blocks = [
            { head: view.keepHead, kind: 'keep' as const, lines: view.keep.map((k) => `${k.label}\t${k.value}`) },
            { head: view.whereHead, kind: 'text' as const, lines: view.whereLost },
            { head: view.howHead, kind: 'text' as const, lines: view.howToWin },
        ].filter((b) => b.lines.length > 0);
        for (const b of blocks) {
            const bodyH = b.kind === 'text' ? b.lines.reduce((s, l) => s + paragraphHeight(l, colW - z.pad * 2, z.body) + 4, 0) : b.lines.length * 56;
            const ph = z.headH + bodyH + 14;
            cursor -= ph;
            const r = { x: colX, y: cursor, w: colW, h: ph };
            panel(out, r, b.head, false);
            let yy = r.y + z.headH;
            for (const l of b.lines) {
                if (b.kind === 'text') yy += paragraph(out, l, { x: r.x + z.pad, y: yy, w: r.w - z.pad * 2 }, false) + 4;
                else {
                    const [k, v] = l.split('\t');
                    const vw = Math.ceil(uxTextWidth(v, z.body)) + 6;
                    out.push({ k: 'text', text: k, size: z.body, color: 'cream', x: r.x + z.pad, y: yy, w: r.w - z.pad * 2 - vw, h: 48 });
                    out.push({ k: 'text', text: v, size: z.body, bold: true, color: 'hi', align: 'right', x: r.x + r.w - z.pad - vw, y: yy, w: vw, h: 48 });
                    yy += 56;
                }
            }
            cursor -= z.gap;
        }
    }
}

/** 明細頁：頁首加一整塊面板，清單由頁面放進面板裡捲動 */
function detailsScreen(f: UxFrame, out: UxItem[], view: BattleResultView, t: BattleResultT): UxRect {
    const z = sizes(f.portrait);
    const top = uxHeader(f, out, { back: t('ui.bresult.report.back'), backName: 'BtnResultBack', title: view.detailsText.title, sub: '' });
    const { x, y, w, h } = f.safe;
    const bottom = y + h - (f.portrait ? 10 : 24);
    const box = { x: x + z.pad, y: top, w: w - z.pad * 2, h: bottom - top };
    out.push({ k: 'box', style: 'row', paint: RESULT_PANEL_PAINT, ...box });
    return { x: box.x + z.pad, y: box.y + z.gap, w: box.w - z.pad * 2, h: box.h - z.gap * 2 };
}

function reportScreen(f: UxFrame, out: UxItem[], view: BattleResultView, t: BattleResultT): void {
    const p = f.portrait;
    const z = sizes(p);
    const top = uxHeader(f, out, { back: t('ui.bresult.report.back'), backName: 'BtnResultBack', title: t('ui.bresult.report.title'), sub: view.reportSub });
    const { x, y, w, h } = f.safe;
    const bottom = y + h - (p ? 10 : 24);
    const left = x + z.pad;
    const full = w - z.pad * 2;
    const hasGoals = view.goals.length > 0;
    const colW = p || !hasGoals ? full : (full - z.gap) / 2;
    const goalsH = (g: { text: string }): number => Math.max(z.rowH, paragraphHeight(g.text, colW - (p ? 74 : 170), z.body) + 16);
    // 三顆星怎麼拿（沒有星級條件資料就不畫這一塊）
    let gr = { x: left, y: top, w: colW, h: 0 };
    if (hasGoals) {
        const goalsTotal = z.headH + view.goals.reduce((s, g) => s + goalsH(g) + z.gap / 2, 0) + 6;
        gr = { x: left, y: top, w: colW, h: p ? goalsTotal : bottom - top };
        out.push({ k: 'box', style: 'row', paint: RESULT_PANEL_PAINT, ...gr });
        out.push({ k: 'text', text: view.goalsHead, size: z.head, bold: true, color: 'hi', x: gr.x + z.pad, y: gr.y + 4, w: gr.w - z.pad * 2, h: z.headH - 4 });
        let yy = gr.y + z.headH;
        for (const g of view.goals) {
            const rh = goalsH(g);
            const badge = p ? 34 : 76;
            out.push({ k: 'box', style: g.ok ? 'rowDone' : 'row', paint: RESULT_ROW_PAINT, x: gr.x + 8, y: yy, w: gr.w - 16, h: rh });
            out.push({ k: 'box', style: 'badge', x: gr.x + 14, y: yy + (rh - badge) / 2, w: badge, h: badge });
            out.push({ k: 'text', text: g.mark, size: p ? 20 : 44, bold: true, color: g.ok ? 'ink' : 'red', align: 'center', valign: 'middle', x: gr.x + 14, y: yy + (rh - badge) / 2, w: badge, h: badge });
            const tx = gr.x + 14 + badge + 10;
            const fit = uxFitText(g.text, gr.x + gr.w - 14 - tx, rh, z.body, z.body);
            out.push({ k: 'text', text: g.text, size: fit.size, color: 'cream', wrap: true, valign: 'top', x: tx, y: yy + (rh - fit.height) / 2, w: gr.x + gr.w - 14 - tx, h: fit.height });
            yy += rh + z.gap / 2;
        }

    }
    // 這場的重點
    const kr = !hasGoals ? { x: left, y: top, w: colW, h: bottom - top } : p ? { x: left, y: gr.y + gr.h + z.gap, w: colW, h: bottom - (gr.y + gr.h + z.gap) } : { x: left + colW + z.gap, y: top, w: colW, h: bottom - top };
    out.push({ k: 'box', style: 'row', paint: RESULT_PANEL_PAINT, ...kr });
    out.push({ k: 'text', text: view.keyHead, size: z.head, bold: true, color: 'hi', x: kr.x + z.pad, y: kr.y + 4, w: kr.w - z.pad * 2, h: z.headH - 4 });
    let ky = kr.y + z.headH;
    if (view.highlight) {
        const hh = p ? 56 : 120;
        out.push({ k: 'box', style: 'rowOn', paint: RESULT_ROW_PAINT, x: kr.x + 8, y: ky, w: kr.w - 16, h: hh });
        const head = hh - 8;
        out.push({ k: 'head', id: view.highlight.id, x: kr.x + 12, y: ky + 4, w: head, h: head });
        out.push({ k: 'text', text: view.highlight.tag, size: z.small, color: 'dim', x: kr.x + 12 + head + 8, y: ky + 4, w: kr.w - head - 40, h: Math.ceil(z.small * 1.3) });
        const fit = uxFitText(view.highlight.line, kr.w - head - 40, hh - Math.ceil(z.small * 1.3) - 8, z.body, z.body);
        out.push({ k: 'text', text: view.highlight.line, size: fit.size, bold: true, color: 'cream', wrap: true, valign: 'top', x: kr.x + 12 + head + 8, y: ky + 4 + Math.ceil(z.small * 1.3), w: kr.w - head - 40, h: Math.max(fit.height, Math.ceil(z.body * 1.3)) });
        ky += hh + z.gap / 2;
    }
    const rowH = p ? 28 : 56;
    for (const s of view.stats) {
        const vw = Math.ceil(uxTextWidth(s.value, z.body)) + 8;
        out.push({ k: 'text', text: s.key, size: z.body, color: 'dim', x: kr.x + z.pad, y: ky, w: kr.w - z.pad * 2 - vw, h: rowH });
        out.push({ k: 'text', text: s.value, size: z.body, bold: true, color: 'hi', align: 'right', x: kr.x + kr.w - z.pad - vw, y: ky, w: vw, h: rowH });
        ky += rowH;
    }
    ky += z.gap / 2;
    out.push({ k: 'text', text: view.whyLabel, size: z.small, color: 'dim', x: kr.x + z.pad, y: ky, w: kr.w - z.pad * 2, h: Math.ceil(z.small * 1.3) });
    ky += Math.ceil(z.small * 1.3);
    const room = Math.max(z.body * UX_LINE, kr.y + kr.h - ky - 8);
    const fit = uxFitText(view.why, kr.w - z.pad * 2, room, z.body, z.body);
    out.push({ k: 'text', text: view.why, size: fit.size, color: 'cream', wrap: true, valign: 'top', x: kr.x + z.pad, y: ky, w: kr.w - z.pad * 2, h: Math.max(fit.height, Math.ceil(z.body * 1.3)) });
}

export function battleResultScreen(width: number, height: number, view: BattleResultView, t: BattleResultT, insets?: UxInsets): Screen {
    const frame = uxFrame(width, height, insets);
    const out: UxItem[] = uxBackdrop(frame, BATTLE_RESULT_BG, view.mode === 'report' ? 0.3 : 0.5);
    // 排版會依空間減少經驗列，複製一份避免改到呼叫端的 view
    const v: BattleResultView = { ...view, exp: [...view.exp] };
    if (view.mode === 'details') return { frame, items: out, list: detailsScreen(frame, out, v, t) };
    if (view.mode === 'report') reportScreen(frame, out, v, t);
    else if (frame.portrait) mainPortrait(frame, out, v, t);
    else mainLandscape(frame, out, v, t);
    void UX_MIN;
    return { frame, items: out };
}
