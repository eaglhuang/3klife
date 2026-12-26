// @spec-source → 招賢館新畫面（PROG-2-12431），設計圖 橫式／直式 09～13
/**
 * RecruitLayout — 招賢館三種頁面的排版（純 TS）：挑人、民間尋訪、還沒開放。
 * 固定版面值在 resources/ui-spec/layouts/recruit-hall-ux.metrics.json，這裡只放計算。
 * Unity 對照：等同一份 RectTransform 佈局，輸出給 UxPainter 畫。
 */
import { uxBackdrop, uxFitText, uxFrame, uxHeader, uxHero, uxTextWidth, UX_MIN, type UxFrame, type UxInsets, type UxItem } from './UxDraw';
import type { RecruitHallView, RecruitLockedView } from './RecruitModel';
import { recruitSay, type RecruitMsg, type RecruitT } from './RecruitText';
import metrics from '../../../resources/ui-spec/layouts/recruit-hall-ux.metrics.json';

export interface UxScreen { frame: UxFrame; items: UxItem[] }

const HALL = 'life/scenes/gov_dais';
const { shared: S, landscape: L, portrait: P } = metrics;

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
    const m = p ? P : L;
    const say = (msg: RecruitMsg): string => recruitSay(t, msg);
    const out = uxBackdrop(f, HALL, S.heroBright);
    const { headH, gap, cols, cellH, cellGap, statH, footH, padX, padY } = m;
    const gridH = p ? cellH * 2 + cellGap : cellH;
    const base = tap + statH + gridH + tap + footH + gap * 4 + padY * 2;
    // 路人傳聞：直屏是面板裡多一行；橫屏是立繪下方的一塊紙條（面板已經滿了）
    const rumorH = view.rumor && p ? P.rumorH : 0;
    const inner = base + (rumorH ? rumorH + gap : 0);
    // 直屏面板佔下面六成，矮螢幕優先放得下內容；橫屏是右邊一塊
    const panelH = p ? Math.max(inner, h * P.panelRatio) : h - headH - L.panelBottomGap;
    const panel = p
        ? { x: 0, y: bottom - panelH, w: f.w, h: f.h - bottom + panelH }
        : { x: x + w * L.panelLeft, y: y + headH + L.panelTopGap, w: w * L.panelWidth - L.panelRight, h: panelH };
    const cx = (p ? x : panel.x) + padX;
    const cw = (p ? w : panel.w) - padX * 2;

    if (view.picked) {
        const top = y + headH + m.heroTopGap;
        const size = p ? (panel.y - top) * P.heroScale : Math.max(L.heroMinH, (bottom - top) * L.heroScale);
        out.push(uxHero(view.picked.id, p ? x + w / 2 : (x + panel.x) / 2 + L.heroShiftX, top + size, size));
    }
    // 標題列後畫，立繪不會蓋到它
    uxHeader(f, out, { back: t('life.panel.backToLobby'), backName: 'BtnRecruitBack', title: say(view.title), sub: say(view.sub), right: { label: t('mission.proj.res.gold'), value: view.gold } });
    out.push({ k: 'box', style: 'panel', ...panel });

    let cy = panel.y + padY;
    const visitSize = m.visitSize;
    const visitLabel = say(view.visit.label);
    const visitW = Math.ceil(uxTextWidth(visitLabel, visitSize)) + m.visitPadW;
    out.push({ k: 'button', name: 'BtnRecruitVisit', action: 'visit', style: 'dark', disabled: !view.visit.ready, label: visitLabel, size: visitSize, x: cx + cw - visitW, y: cy, w: visitW, h: tap });
    const picked = view.picked;
    if (!picked) {
        out.push({ k: 'text', text: t('ui.recruit.empty'), size: m.emptySize, color: 'cream', align: 'center', x: cx, y: cy + tap + gap, w: cw, h: m.emptyH });
        return { frame: f, items: out };
    }
    const facSize = m.factionSize;
    const faction = picked.faction ? say(picked.faction) : '';
    const facW = faction ? Math.ceil(uxTextWidth(faction, facSize)) + S.textSlack : 0;
    const nameRoom = cw - visitW - m.factionNameGap - facW - m.factionSide;
    const nameSize = fitLine(picked.name, nameRoom, m.nameSize, font);
    const nameW = Math.min(nameRoom, Math.ceil(uxTextWidth(picked.name, nameSize)) + S.textSlack);
    out.push({ k: 'text', text: picked.name, size: nameSize, bold: true, color: 'cream', x: cx, y: cy, w: nameW, h: tap });
    if (facW) out.push({ k: 'text', text: faction, size: facSize, color: 'dim', x: cx + nameW + m.factionSide, y: cy + m.factionY, w: facW, h: tap });
    cy += tap + gap;

    const statGap = m.statGap;
    const statW = (cw - statGap * (picked.stats.length - 1)) / picked.stats.length;
    picked.stats.forEach((s, i) => {
        const sx = cx + i * (statW + statGap);
        const labelH = m.statLabelH;
        out.push({ k: 'box', style: 'row', x: sx, y: cy, w: statW, h: statH });
        out.push({ k: 'text', text: say(s.label), size: m.statLabelSize, color: 'dim', align: 'center', x: sx, y: cy + S.statTextInset, w: statW, h: labelH });
        out.push({ k: 'text', text: s.value, size: m.statValueSize, bold: true, color: 'cream', align: 'center', x: sx, y: cy + labelH + S.statTextInset, w: statW, h: statH - labelH - S.statValueTrim });
    });
    cy += statH + gap;
    if (rumorH) {
        const fit = uxFitText(view.rumor, cw, rumorH, P.rumorSize, font);
        out.push({ k: 'text', text: view.rumor, size: fit.size, color: 'dim', wrap: true, x: cx, y: cy, w: cw, h: rumorH });
        cy += rumorH + gap;
    } else if (view.rumor && view.picked) {
        const r = L.rumorSlip;
        const slip = { x: x + r.x, y: bottom - r.bottom - r.h, w: panel.x - x - r.x - r.panelGap, h: r.h };
        const pad = r.pad;
        const fit = uxFitText(view.rumor, slip.w - pad * 2, slip.h - pad, r.size, font);
        out.push({ k: 'box', style: 'paper', ...slip });
        out.push({ k: 'text', text: view.rumor, size: fit.size, color: 'ink', wrap: true, valign: 'middle', x: slip.x + pad, y: slip.y + pad / 2, w: slip.w - pad * 2, h: slip.h - pad });
    }

    const cellW = (cw - cellGap * (cols - 1)) / cols;
    const head = m.head;
    view.people.forEach((who, i) => {
        const mx = cx + (i % cols) * (cellW + cellGap);
        const my = cy + Math.floor(i / cols) * (cellH + cellGap);
        const nameAt = my + head + m.nameY;
        const nameRoomW = cellW - S.textSlack;
        out.push({ k: 'button', name: `BtnRecruitPerson${i}`, action: `pick:${i}`, style: who.id === picked.id ? 'rowOn' : 'row', x: mx, y: my, w: cellW, h: cellH });
        out.push({ k: 'head', id: who.id, x: mx + (cellW - head) / 2, y: my + m.headY, w: head, h: head });
        out.push({ k: 'text', text: who.name, size: fitLine(who.name, nameRoomW, m.personSize, font), bold: true, color: 'cream', align: 'center', x: mx + S.cellTextInset, y: nameAt, w: nameRoomW, h: my + cellH - nameAt - S.cellBottomInset });
        if (!who.owned) return;
        const size = m.tagSize;
        const tag = { w: Math.ceil(uxTextWidth(t('ui.recruit.have'), size)) + m.tagPadW, h: m.tagH };
        const at = { x: mx + cellW - tag.w, y: my, ...tag };
        out.push({ k: 'box', style: 'badge', ...at });
        out.push({ k: 'text', text: t('ui.recruit.have'), size, bold: true, color: 'ink', align: 'center', ...at });
    });
    cy += gridH + gap;

    if (view.pages > 1) {
        const bw = m.pagerBtnW;
        const tw = m.pagerTextW;
        const px = cx + (cw - bw * 2 - tw) / 2;
        out.push({ k: 'button', name: 'BtnRecruitPrev', action: 'page:-1', style: 'dark', icon: 'left', disabled: view.page <= 0, x: px, y: cy, w: bw, h: tap });
        out.push({ k: 'text', text: t('ui.academy.shop.page', String(view.page + 1), String(view.pages)), size: m.pagerSize, color: 'cream', align: 'center', x: px + bw, y: cy, w: tw, h: tap });
        out.push({ k: 'button', name: 'BtnRecruitNext', action: 'page:1', style: 'dark', icon: 'right', disabled: view.page >= view.pages - 1, x: px + bw + tw, y: cy, w: bw, h: tap });
    }
    const go = view.go;
    if (go) {
        const label = say(go.label);
        const size = fitLine(label, cw - m.goInset, m.goSize, font);
        out.push({ k: 'button', name: 'BtnRecruitGo', action: go.action, style: 'gold', label, sub: go.sub && say(go.sub), disabled: go.disabled, size, x: cx, y: (p ? bottom : panel.y + panel.h) - padY - footH, w: cw, h: footH });
    }
    return { frame: f, items: out };
}

/** 尋訪結果：紙卡寫經過，最後一句是誰加入 */
export function recruitVisitScreen(width: number, height: number, v: { sub: RecruitMsg | null; lines: readonly RecruitMsg[] }, t: RecruitT, insets?: UxInsets): UxScreen {
    const f = uxFrame(width, height, insets);
    const p = f.portrait;
    const { x, y, w, h } = f.safe;
    const m = p ? P : L;
    const out = uxBackdrop(f, 'life/scenes/out_forest', S.visitBright);
    const top = uxHeader(f, out, { back: t('ui.recruit.back'), backName: 'BtnRecruitBack', title: t('ui.recruit.btn.rescue'), sub: v.sub ? recruitSay(t, v.sub) : '' });
    const min = p ? UX_MIN.portrait.font : UX_MIN.landscape.font;
    const btnH = m.visitBtnH;
    const btnY = y + h - m.visitBtnMargin - btnH;
    const btnW = p ? w - P.visitSideMargin : L.visitBtnW;
    const paperW = p ? w - P.visitSideMargin : Math.min(w - L.visitPaperSide, L.visitPaperMaxW);
    const padX = m.visitPadX;
    const padY = m.visitPadY;
    const px = x + (w - paperW) / 2;
    const room = (btnY - top - padY * 2 - S.visitTitleRoom) / v.lines.length;
    const rows = v.lines.map((line) => recruitSay(t, line)).map((text) => ({ text, ...uxFitText(text, paperW - padX * 2, room, m.visitLineSize, min) }));
    const paperH = rows.reduce((n, r) => n + r.height, padY * 2);
    let ly = btnY - m.visitPaperGap - paperH;
    out.push({ k: 'box', style: 'paper', x: px, y: ly, w: paperW, h: paperH });
    ly += padY;
    rows.forEach((r, i) => {
        out.push({ k: 'text', text: r.text, size: r.size, bold: i === rows.length - 1, color: 'ink', wrap: true, valign: 'top', x: px + padX, y: ly, w: paperW - padX * 2, h: r.height });
        ly += r.height;
    });
    out.push({ k: 'button', name: 'BtnRecruitVisitDone', action: 'back', style: 'gold', label: t('ui.recruit.back'), size: m.visitDoneSize, x: x + (w - btnW) / 2, y: btnY, w: btnW, h: btnH });
    return { frame: f, items: out };
}

export function recruitLockedScreen(width: number, height: number, v: RecruitLockedView, t: RecruitT, insets?: UxInsets): UxScreen {
    const f = uxFrame(width, height, insets);
    const p = f.portrait;
    const { x, y, w, h } = f.safe;
    const m = p ? P : L;
    const out = uxBackdrop(f, HALL, S.lockedBright);
    const top = uxHeader(f, out, { back: t('life.panel.backToLobby'), backName: 'BtnRecruitBack', title: t('ui.recruit.title'), sub: t('ui.recruit.locked.sub') });
    const min = p ? UX_MIN.portrait.font : UX_MIN.landscape.font;
    const pw = p ? w - P.lockSideMargin : L.lockW;
    const padX = m.lockPadX;
    const cw = pw - padX * 2;
    const gap = m.lockGap;
    const titleH = m.lockTitleH;
    const barH = m.lockBarH;
    const btnH = m.lockBtnH;
    const note = uxFitText(t('ui.recruit.locked.note'), cw, m.lockNoteH, m.lockNoteSize, min);
    const ph = padX * S.lockPanelPadFactor + titleH + barH + note.height + btnH + gap * 3;
    const panel = { x: x + (w - pw) / 2, y: top + Math.max(0, (y + h - top - ph) * S.lockPanelBias), w: pw, h: ph };
    const cx = panel.x + padX;
    let cy = panel.y + padX * S.lockTopFactor;
    out.push({ k: 'box', style: 'panel', ...panel });
    const title = recruitSay(t, v.title);
    out.push({ k: 'text', text: title, size: fitLine(title, cw, m.lockTitleSize, min), bold: true, color: 'hi', align: 'center', x: cx, y: cy, w: cw, h: titleH });
    cy += titleH + gap;
    const size = m.lockLabelSize;
    const label = t('mission.proj.res.officerExp');
    const count = `${v.exp}／${v.need}`;
    const labelW = Math.ceil(uxTextWidth(label, size)) + S.textSlack;
    const countW = Math.ceil(uxTextWidth(count, size)) + S.textSlack;
    const side = m.lockBarSide;
    const bar = { x: cx + labelW + side, y: cy + barH * S.lockBarTop, w: cw - labelW - countW - side * 2, h: barH * S.lockBarHeight };
    out.push({ k: 'text', text: label, size, color: 'cream', x: cx, y: cy, w: labelW, h: barH });
    out.push({ k: 'box', style: 'bar', ...bar });
    const line = m.lockBarLine;
    const fill = (bar.w - line * 2) * Math.min(1, v.need > 0 ? v.exp / v.need : 1);
    if (fill > 0) out.push({ k: 'box', style: 'barFill', x: bar.x + line, y: bar.y + line, w: fill, h: bar.h - line * 2 });
    out.push({ k: 'text', text: count, size, bold: true, color: 'cream', align: 'right', x: cx + cw - countW, y: cy, w: countW, h: barH });
    cy += barH + gap;
    out.push({ k: 'text', text: t('ui.recruit.locked.note'), size: note.size, color: 'cream', align: 'center', wrap: true, x: cx, y: cy, w: cw, h: note.height });
    cy += note.height + gap;
    out.push({ k: 'button', name: 'BtnRecruitOfficer', action: 'officer', style: 'gold', label: t('ui.recruit.locked.go'), size: m.lockGoSize, x: cx, y: cy, w: cw, h: btnH });
    return { frame: f, items: out };
}
