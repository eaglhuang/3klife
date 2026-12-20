// @spec-source → 招賢館新畫面（PROG-2-12431），設計圖 橫式／直式 09～13
/**
 * RecruitLayout — 招賢館三種頁面的排版（純 TS）：挑人、民間尋訪、還沒開放。
 * Unity 對照：等同一份 RectTransform 佈局，輸出給 UxPainter 畫。
 */
import { uxBackdrop, uxFitText, uxFrame, uxHeader, uxHero, uxTextWidth, UX_MIN, type UxFrame, type UxInsets, type UxItem } from './UxDraw';
import type { RecruitHallView, RecruitLockedView } from './RecruitModel';
import type { RecruitT } from './RecruitText';

export interface UxScreen { frame: UxFrame; items: UxItem[] }

const HALL = 'life/scenes/gov_dais';

/** 從大字縮到放得下，不小於下限 */
function fitLine(text: string, width: number, size: number, min: number): number {
    return Math.max(min, Math.min(size, Math.floor(width / Math.max(1, uxTextWidth(text, 1)))));
}

export function recruitHallScreen(width: number, height: number, view: RecruitHallView, t: RecruitT, insets?: UxInsets): UxScreen {
    const f = uxFrame(width, height, insets);
    const p = f.portrait;
    const { tap, font } = p ? UX_MIN.portrait : UX_MIN.landscape;
    const { x, y, w, h } = f.safe;
    const bottom = y + h;
    const out = uxBackdrop(f, HALL, 0.75);
    const headH = p ? 58 : 122;

    const gap = 10;
    const cols = p ? 3 : 6;
    const cellH = p ? 82 : 156;
    const cellGap = p ? 8 : 14;
    const statH = p ? 52 : 102;
    const footH = p ? 58 : 118;
    const gridH = p ? cellH * 2 + cellGap : cellH;
    const padX = p ? 12 : 26;
    const padY = p ? 12 : 14;
    const base = tap + statH + gridH + tap + footH + gap * 4 + padY * 2;
    // 路人傳聞：直屏是面板裡多一行；橫屏是立繪下方的一塊紙條（面板已經滿了）
    const rumorH = view.rumor && p ? 38 : 0;
    const inner = base + (rumorH ? rumorH + gap : 0);
    // 直屏面板佔下面六成，矮螢幕優先放得下內容；橫屏是右邊一塊
    const panelH = p ? Math.max(inner, h * 0.6) : h - headH - 28;
    const panel = p
        ? { x: 0, y: bottom - panelH, w: f.w, h: f.h - bottom + panelH }
        : { x: x + w * 0.443, y: y + headH + 12, w: w * 0.557 - 28, h: panelH };
    const cx = (p ? x : panel.x) + padX;
    const cw = (p ? w : panel.w) - padX * 2;

    if (view.picked) {
        const top = y + headH + (p ? 12 : 16);
        const size = p ? (panel.y - top) * 1.75 : Math.max(1000, (bottom - top) * 1.36);
        out.push(uxHero(view.picked.id, p ? x + w / 2 : (x + panel.x) / 2 + 20, top + size, size));
    }
    // 標題列後畫，立繪不會蓋到它
    uxHeader(f, out, { back: t('life.panel.backToLobby'), backName: 'BtnRecruitBack', title: view.title, sub: view.sub, right: { label: t('mission.proj.res.gold'), value: view.gold } });
    out.push({ k: 'box', style: 'panel', ...panel });

    let cy = panel.y + padY;
    const visitSize = p ? 14 : 32;
    const visitW = Math.ceil(uxTextWidth(view.visit.label, visitSize)) + (p ? 24 : 60);
    out.push({ k: 'button', name: 'BtnRecruitVisit', action: 'visit', style: 'dark', disabled: !view.visit.ready, label: view.visit.label, size: visitSize, x: cx + cw - visitW, y: cy, w: visitW, h: tap });
    const picked = view.picked;
    if (!picked) {
        out.push({ k: 'text', text: t('ui.recruit.empty'), size: p ? 16 : 36, color: 'cream', align: 'center', x: cx, y: cy + tap + gap, w: cw, h: p ? 60 : 120 });
        return { frame: f, items: out };
    }
    const facSize = p ? 14 : 32;
    const facW = picked.faction ? Math.ceil(uxTextWidth(picked.faction, facSize)) + 4 : 0;
    const nameRoom = cw - visitW - (p ? 8 : 20) - facW - (p ? 10 : 26);
    const nameSize = fitLine(picked.name, nameRoom, p ? 24 : 56, font);
    const nameW = Math.min(nameRoom, Math.ceil(uxTextWidth(picked.name, nameSize)) + 4);
    out.push({ k: 'text', text: picked.name, size: nameSize, bold: true, color: 'cream', x: cx, y: cy, w: nameW, h: tap });
    if (facW) out.push({ k: 'text', text: picked.faction, size: facSize, color: 'dim', x: cx + nameW + (p ? 10 : 26), y: cy + (p ? 3 : 6), w: facW, h: tap });
    cy += tap + gap;

    const statGap = p ? 6 : 12;
    const statW = (cw - statGap * 4) / 5;
    picked.stats.forEach((s, i) => {
        const sx = cx + i * (statW + statGap);
        const labelH = p ? 20 : 42;
        out.push({ k: 'box', style: 'row', x: sx, y: cy, w: statW, h: statH });
        out.push({ k: 'text', text: s.label, size: p ? 13 : 29, color: 'dim', align: 'center', x: sx, y: cy + 3, w: statW, h: labelH });
        out.push({ k: 'text', text: s.value, size: p ? 21 : 42, bold: true, color: 'cream', align: 'center', x: sx, y: cy + labelH + 3, w: statW, h: statH - labelH - 6 });
    });
    cy += statH + gap;
    if (rumorH) {
        const fit = uxFitText(view.rumor, cw, rumorH, 15, font);
        out.push({ k: 'text', text: view.rumor, size: fit.size, color: 'dim', wrap: true, x: cx, y: cy, w: cw, h: rumorH });
        cy += rumorH + gap;
    } else if (view.rumor && view.picked) {
        const slip = { x: x + 24, y: bottom - 24 - 110, w: panel.x - x - 24 - 24, h: 110 };
        const pad = 22;
        const fit = uxFitText(view.rumor, slip.w - pad * 2, slip.h - pad, 36, font);
        out.push({ k: 'box', style: 'paper', ...slip });
        out.push({ k: 'text', text: view.rumor, size: fit.size, color: 'ink', wrap: true, valign: 'middle', x: slip.x + pad, y: slip.y + pad / 2, w: slip.w - pad * 2, h: slip.h - pad });
    }

    const cellW = (cw - cellGap * (cols - 1)) / cols;
    const head = p ? 56 : 106;
    view.people.forEach((m, i) => {
        const mx = cx + (i % cols) * (cellW + cellGap);
        const my = cy + Math.floor(i / cols) * (cellH + cellGap);
        const nameAt = my + head + (p ? 3 : 6);
        out.push({ k: 'button', name: `BtnRecruitPerson${i}`, action: `pick:${i}`, style: m.id === picked.id ? 'rowOn' : 'row', x: mx, y: my, w: cellW, h: cellH });
        out.push({ k: 'head', id: m.id, x: mx + (cellW - head) / 2, y: my + (p ? 3 : 6), w: head, h: head });
        out.push({ k: 'text', text: m.name, size: fitLine(m.name, cellW - 4, p ? 14 : 30, font), bold: true, color: 'cream', align: 'center', x: mx + 2, y: nameAt, w: cellW - 4, h: my + cellH - nameAt - 2 });
        if (!m.owned) return;
        const size = p ? 13 : 29;
        const tag = { w: Math.ceil(uxTextWidth(t('ui.recruit.have'), size)) + (p ? 8 : 12), h: p ? 19 : 38 };
        const at = { x: mx + cellW - tag.w, y: my, ...tag };
        out.push({ k: 'box', style: 'badge', ...at });
        out.push({ k: 'text', text: t('ui.recruit.have'), size, bold: true, color: 'ink', align: 'center', ...at });
    });
    cy += gridH + gap;

    if (view.pages > 1) {
        const bw = p ? 60 : 124;
        const tw = p ? 110 : 220;
        const px = cx + (cw - bw * 2 - tw) / 2;
        out.push({ k: 'button', name: 'BtnRecruitPrev', action: 'page:-1', style: 'dark', icon: 'left', disabled: view.page <= 0, x: px, y: cy, w: bw, h: tap });
        out.push({ k: 'text', text: t('ui.academy.shop.page', String(view.page + 1), String(view.pages)), size: p ? 14 : 32, color: 'cream', align: 'center', x: px + bw, y: cy, w: tw, h: tap });
        out.push({ k: 'button', name: 'BtnRecruitNext', action: 'page:1', style: 'dark', icon: 'right', disabled: view.page >= view.pages - 1, x: px + bw + tw, y: cy, w: bw, h: tap });
    }
    const go = view.go;
    if (go) {
        const size = fitLine(go.label, cw - (p ? 20 : 60), p ? 20 : 40, font);
        out.push({ k: 'button', name: 'BtnRecruitGo', action: go.action, style: 'gold', label: go.label, sub: go.sub, disabled: go.disabled, size, x: cx, y: (p ? bottom : panel.y + panel.h) - padY - footH, w: cw, h: footH });
    }
    return { frame: f, items: out };
}

/** 尋訪結果：紙卡寫經過，最後一句是誰加入 */
export function recruitVisitScreen(width: number, height: number, v: { sub: string; lines: readonly string[] }, t: RecruitT, insets?: UxInsets): UxScreen {
    const f = uxFrame(width, height, insets);
    const p = f.portrait;
    const { x, y, w, h } = f.safe;
    const out = uxBackdrop(f, 'life/scenes/out_forest', 0.9);
    const top = uxHeader(f, out, { back: t('ui.recruit.back'), backName: 'BtnRecruitBack', title: t('ui.recruit.btn.rescue'), sub: v.sub });
    const min = p ? UX_MIN.portrait.font : UX_MIN.landscape.font;
    const btnH = p ? 58 : 116;
    const btnY = y + h - (p ? 20 : 40) - btnH;
    const btnW = p ? w - 28 : 720;
    const paperW = p ? w - 28 : Math.min(w - 120, 1320);
    const padX = p ? 18 : 52;
    const padY = p ? 18 : 34;
    const px = x + (w - paperW) / 2;
    const room = (btnY - top - padY * 2 - 24) / v.lines.length;
    const rows = v.lines.map((text) => ({ text, ...uxFitText(text, paperW - padX * 2, room, p ? 17 : 38, min) }));
    const paperH = rows.reduce((n, r) => n + r.height, padY * 2);
    let ly = btnY - (p ? 22 : 40) - paperH;
    out.push({ k: 'box', style: 'paper', x: px, y: ly, w: paperW, h: paperH });
    ly += padY;
    rows.forEach((r, i) => {
        out.push({ k: 'text', text: r.text, size: r.size, bold: i === rows.length - 1, color: 'ink', wrap: true, valign: 'top', x: px + padX, y: ly, w: paperW - padX * 2, h: r.height });
        ly += r.height;
    });
    out.push({ k: 'button', name: 'BtnRecruitVisitDone', action: 'back', style: 'gold', label: t('ui.recruit.back'), size: p ? 20 : 42, x: x + (w - btnW) / 2, y: btnY, w: btnW, h: btnH });
    return { frame: f, items: out };
}

export function recruitLockedScreen(width: number, height: number, v: RecruitLockedView, t: RecruitT, insets?: UxInsets): UxScreen {
    const f = uxFrame(width, height, insets);
    const p = f.portrait;
    const { x, y, w, h } = f.safe;
    const out = uxBackdrop(f, HALL, 0.4);
    const top = uxHeader(f, out, { back: t('life.panel.backToLobby'), backName: 'BtnRecruitBack', title: t('ui.recruit.title'), sub: t('ui.recruit.locked.sub') });
    const min = p ? UX_MIN.portrait.font : UX_MIN.landscape.font;
    const pw = p ? w - 28 : 900;
    const padX = p ? 18 : 52;
    const cw = pw - padX * 2;
    const gap = p ? 16 : 26;
    const titleH = p ? 34 : 70;
    const barH = p ? 24 : 50;
    const btnH = p ? 58 : 116;
    const note = uxFitText(t('ui.recruit.locked.note'), cw, p ? 70 : 150, p ? 15 : 34, min);
    const ph = padX * 1.5 + titleH + barH + note.height + btnH + gap * 3;
    const panel = { x: x + (w - pw) / 2, y: top + Math.max(0, (y + h - top - ph) * 0.4), w: pw, h: ph };
    const cx = panel.x + padX;
    let cy = panel.y + padX * 0.75;
    out.push({ k: 'box', style: 'panel', ...panel });
    out.push({ k: 'text', text: v.title, size: fitLine(v.title, cw, p ? 21 : 46, min), bold: true, color: 'hi', align: 'center', x: cx, y: cy, w: cw, h: titleH });
    cy += titleH + gap;
    const size = p ? 15 : 34;
    const label = t('mission.proj.res.officerExp');
    const count = `${v.exp}／${v.need}`;
    const labelW = Math.ceil(uxTextWidth(label, size)) + 4;
    const countW = Math.ceil(uxTextWidth(count, size)) + 4;
    const side = p ? 10 : 20;
    const bar = { x: cx + labelW + side, y: cy + barH * 0.22, w: cw - labelW - countW - side * 2, h: barH * 0.56 };
    out.push({ k: 'text', text: label, size, color: 'cream', x: cx, y: cy, w: labelW, h: barH });
    out.push({ k: 'box', style: 'bar', ...bar });
    const line = p ? 2 : 4;
    const fill = (bar.w - line * 2) * Math.min(1, v.need > 0 ? v.exp / v.need : 1);
    if (fill > 0) out.push({ k: 'box', style: 'barFill', x: bar.x + line, y: bar.y + line, w: fill, h: bar.h - line * 2 });
    out.push({ k: 'text', text: count, size, bold: true, color: 'cream', align: 'right', x: cx + cw - countW, y: cy, w: countW, h: barH });
    cy += barH + gap;
    out.push({ k: 'text', text: t('ui.recruit.locked.note'), size: note.size, color: 'cream', align: 'center', wrap: true, x: cx, y: cy, w: cw, h: note.height });
    cy += note.height + gap;
    out.push({ k: 'button', name: 'BtnRecruitOfficer', action: 'officer', style: 'gold', label: t('ui.recruit.locked.go'), size: p ? 20 : 42, x: cx, y: cy, w: cw, h: btnH });
    return { frame: f, items: out };
}
