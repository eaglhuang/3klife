// @spec-source → 外交與征伐新畫面（PROG-2-12424），設計圖 橫式／直式 05、06、09
/**
 * RivalBoard — 外交與征伐共用的版面（純 TS）：諸侯頭像兩欄可捲動、中間立繪、右側（直屏在下方）分頁與交情條。
 *
 * Unity 對照：兩個畫面共用的 Prefab，動作卡由各自的 Layout 填。
 */
import { allianceTreatyTuning } from '../../core/systems/diplomacy/AllianceTreaty';
import { formatThousands as num } from '../../core/systems/FoodLabelText';
import { relationTier, type NationState } from '../../core/systems/RivalNations';
import type { RivalBlock } from './DiplomacyModel';
import type { RivalKey, RivalT } from './RivalText';
import { uxStock, uxStockWidth } from './UxConfirm';
import { uxBackdrop, uxFrame, uxHeader, uxHero, uxLineCount, uxSay, uxTextWidth, UX_LINE, type UxFrame, type UxInsets, type UxItem, type UxRect } from './UxDraw';

export const RIVAL_BG = 'life/scenes/gov_hall';
/** 交情可以是負的；用真正的負號，跟數字等寬 */
export const signed = (value: number): string => (value < 0 ? `−${-value}` : String(value));

/** 勢力現任君主；名字查不到時由宿主給勢力名 */
export interface RivalLeader { id: string; name: string }
export type RivalTab = 'diplomacy' | 'campaign';

export interface RivalBoardState {
    /** 勢力 id → 城數；開局表開著才給 */
    cityCounts?: Readonly<Record<string, number>>;
    nations: readonly NationState[];
    leader: (nationId: string) => RivalLeader;
    selected: string;
    /** 頭像列第一排是第幾排 */
    scroll: number;
    gold: number;
    /** 頭像格上方的小標（情報呼應）；鍵＝勢力 id */
    marks?: Readonly<Record<string, string>>;
}

/** 頭像列在哪裡、一排多高、最多能捲到第幾排，給拖曳用（邏輯尺寸） */
export interface RivalListArea { rect: UxRect; rowH: number; maxScroll: number }
/** 分頁與交情條畫完後，動作卡可以用的位置 */
export interface RivalBoard { frame: UxFrame; items: UxItem[]; list: RivalListArea; body: UxRect }
export interface RivalStock { label: string; value: string }

const COLS = 2;

export function blockText(block: RivalBlock, t: RivalT): string {
    return t(`ui.rival.ux.block.${block.kind}`, block.n === undefined ? '' : num(block.n));
}

export function rivalStock(gold: number, t: RivalT, food?: number): RivalStock[] {
    const stock = [{ label: t('ui.domestic.res.gold'), value: num(gold) }];
    return food === undefined ? stock : [...stock, { label: t('ui.domestic.res.food'), value: num(food) }];
}

/** 標題列加庫存 */
export function rivalHeader(f: UxFrame, out: UxItem[], o: { back: string; title: string; sub: string; stock: readonly RivalStock[] }): void {
    const stockW = o.stock.length ? uxStockWidth(f, o.stock) : 0;
    uxHeader({ ...f, safe: { ...f.safe, w: f.safe.w - stockW } }, out, { back: o.back, backName: 'BtnRivalBack', title: o.title, sub: o.sub });
    if (o.stock.length) uxStock(f, out, o.stock);
}

/** 把捲動位置限制在範圍內 */
export const clampScroll = (scroll: number, list: RivalListArea): number => Math.max(0, Math.min(list.maxScroll, Math.round(scroll)));

/** 讓這位諸侯出現在頭像列裡：捲到他的上一排，畫的時候再限制範圍 */
export const scrollTo = (nations: readonly NationState[], id: string): number => Math.max(0, Math.floor(nations.findIndex((n) => n.id === id) / COLS) - 1);

function drawList(p: boolean, out: UxItem[], r: UxRect, s: RivalBoardState): RivalListArea {
    const gap = p ? 6 : 12;
    const bar = p ? 4 : 8;
    const cellW = (r.w - bar - gap * COLS) / COLS;
    const visible = Math.max(1, Math.floor((r.h + gap) / ((p ? 76 : 150) + gap)));
    const cellH = (r.h - gap * (visible - 1)) / visible;
    const rows = Math.ceil(s.nations.length / COLS);
    const list = { rect: r, rowH: cellH + gap, maxScroll: Math.max(0, rows - visible) };
    const first = clampScroll(s.scroll, list);
    const nameH = p ? 20 : 42;
    const head = Math.min(cellH - nameH - (p ? 8 : 14), cellW - 8);
    s.nations.slice(first * COLS, (first + visible) * COLS).forEach((nation, i) => {
        const leader = s.leader(nation.id);
        const on = nation.id === s.selected;
        const x = r.x + (i % COLS) * (cellW + gap);
        const y = r.y + Math.floor(i / COLS) * list.rowH;
        const top = y + (cellH - head - nameH) / 2;
        out.push(
            { k: 'button', name: `BtnRival_${nation.id}`, action: `nation:${nation.id}`, style: on ? 'rowOn' : 'row', x, y, w: cellW, h: cellH },
            { k: 'head', id: leader.id, faded: !!nation.fallen, x: x + (cellW - head) / 2, y: top, w: head, h: head },
            ...(s.marks?.[nation.id] ? [{ k: 'text' as const, text: s.marks[nation.id], size: p ? 13 : 29, color: 'hi' as const, bold: true, align: 'center' as const, x: x + 2, y, w: cellW - 4, h: p ? 16 : 34 }] : []),
            { k: 'text', text: leader.name, size: p ? 13 : 29, color: 'cream', bold: on, align: 'center', x: x + 2, y: top + head, w: cellW - 4, h: nameH },
        );
    });
    if (list.maxScroll > 0) {
        const x = r.x + r.w - bar;
        out.push({ k: 'box', style: 'line', x, y: r.y, w: bar, h: r.h });
        out.push({ k: 'box', style: 'tubeBand', x, y: r.y + (r.h * first) / rows, w: bar, h: (r.h * visible) / rows });
    }
    return list;
}

function drawRelation(p: boolean, out: UxItem[], x: number, y: number, w: number, nation: NationState, t: RivalT): void {
    const textH = p ? 24 : 48;
    const size = p ? 14 : 32;
    const tier = nation.atWar ? t('ui.rival.ux.block.war') : t(`ui.rival.ux.tier.${relationTier(nation)}`);
    const value = `${tier}　${signed(nation.relation)}`;
    const valueW = Math.ceil(uxTextWidth(value, size) + 6);
    const bar = { x, y: y + textH + (p ? 3 : 6), w, h: p ? 10 : 18 };
    const at = (relation: number): number => ((relation + 100) / 200) * w;
    out.push(
        { k: 'text', text: t('ui.rival.ux.relation'), size, color: 'dim', x, y, w: w - valueW, h: textH },
        { k: 'text', text: value, size, color: 'cream', bold: true, align: 'right', x: x + w - valueW, y, w: valueW, h: textH },
        { k: 'box', style: 'rowDone', ...bar },
    );
    const fill = at(nation.relation);
    if (fill >= 1) out.push({ k: 'box', style: nation.relation < 0 ? 'tag' : 'tubeBand', ...bar, w: fill });
    // 白線：到這裡才能談結盟
    const mark = p ? 5 : 10;
    out.push({ k: 'box', style: 'paper', x: x + at(allianceTreatyTuning().allianceMinRelation) - mark / 2, y: bar.y - (p ? 3 : 6), w: mark, h: bar.h + (p ? 6 : 12) });
}

export function rivalBoard(width: number, height: number, tab: RivalTab, sub: RivalKey, s: RivalBoardState, t: RivalT, insets?: UxInsets): RivalBoard {
    const f = uxFrame(width, height, insets);
    const p = f.portrait;
    const { safe } = f;
    const side = p ? 12 : 28;
    const out = uxBackdrop(f, RIVAL_BG, 0.6);
    const nation = s.nations.find((n) => n.id === s.selected) ?? s.nations[0];
    const leader = s.leader(nation.id);

    const top = safe.y + (p ? 70 : 146);
    const panel: UxRect = p ? { x: safe.x, y: safe.y + safe.h - 408, w: safe.w, h: 408 }
        : { x: safe.x + safe.w - side - 800, y: top, w: 800, h: safe.y + safe.h - side - top };
    const list: UxRect = { x: safe.x + side, y: top, w: p ? 152 : 300, h: (p ? panel.y - 12 : panel.y + panel.h) - top };
    const heroL = list.x + list.w;
    const heroR = p ? safe.x + safe.w : panel.x;
    const floor = p ? panel.y : f.h;
    const heroH = Math.min((floor - top) * 1.3, (heroR - heroL) * 1.5 * 1.25);
    out.push(uxHero(leader.id, (heroL + heroR) / 2, Math.max(top - (p ? 4 : 10), floor - heroH) + heroH, heroH));

    rivalHeader(f, out, { back: t('life.panel.backToLobby'), title: t(`ui.rival.ux.${tab}`), sub: t(sub), stock: rivalStock(s.gold, t) });
    const area = drawList(p, out, list, s);

    // 直屏貼底：多畫一截藏在畫面外，只看得到上面兩個圓角
    out.push({ k: 'box', style: 'panel', ...(p ? { x: -2, y: panel.y, w: f.w + 4, h: f.h - panel.y + 20 } : panel) });
    const pad = p ? 15 : 30;
    const x = panel.x + pad;
    const w = panel.w - pad * 2;
    const tabY = panel.y + (p ? 10 : 22);
    const tabH = p ? 48 : 106;
    const gap = p ? 8 : 16;
    const tabW = (w - gap) / 2;
    (['diplomacy', 'campaign'] as const).forEach((id, i) => {
        out.push({ k: 'button', name: `BtnTab_${id}`, action: `tab:${id}`, style: id === tab ? 'rowOn' : 'dark', label: t(`ui.rival.ux.${id}`), size: p ? 16 : 36, x: x + i * (tabW + gap), y: tabY, w: tabW, h: tabH });
    });
    const nameY = tabY + tabH + (p ? 4 : 8);
    const nameH = p ? 34 : 58;
    // 天下征戰開局表開著時寫城數，和地圖一致
    const info = s.cityCounts
        ? t('ui.rival.ux.info_cities', num(nation.troops), num(s.cityCounts[nation.id] ?? 0))
        : t('ui.rival.ux.info', num(nation.troops), num(nation.territories));
    const infoW = Math.ceil(uxTextWidth(info, p ? 14 : 30) + 6);
    out.push(
        { k: 'text', text: leader.name, size: p ? 22 : 46, color: 'hi', bold: true, x, y: nameY, w: w - infoW, h: nameH },
        { k: 'text', text: info, size: p ? 14 : 30, color: 'dim', align: 'right', x: x + w - infoW, y: nameY, w: infoW, h: nameH },
    );
    const relationY = nameY + nameH;
    drawRelation(p, out, x, relationY, w, nation, t);
    const bodyY = relationY + (p ? 50 : 88);
    return { frame: f, items: out, list: area, body: { x, y: bodyY, w, h: panel.y + panel.h - (p ? 16 : 30) - bodyY } };
}

export interface RivalOption { name: string; action: string; label: string; sub: string; block: RivalBlock | null; on: boolean }
export interface RivalMain { action: string; label: string; sub: string }

/** 兩張動作卡、一行說明、主按鈕；block 有值時卡片變暗並寫原因 */
export function drawRivalActions(f: UxFrame, out: UxItem[], r: UxRect, options: readonly RivalOption[], note: string, main: RivalMain | null, t: RivalT): void {
    const p = f.portrait;
    const gap = p ? 8 : 16;
    const mainH = p ? 63 : 126;
    const noteH = p ? 26 : 44;
    const cardH = Math.min(p ? 104 : 190, r.h - mainH - noteH - gap * 2);
    const cardW = (r.w - gap * (options.length - 1)) / options.length;
    options.forEach((o, i) => out.push({
        k: 'button', name: o.name, action: o.action, style: o.on ? 'rowOn' : o.block ? 'rowDone' : 'dark', disabled: !!o.block,
        label: o.label, sub: o.block ? blockText(o.block, t) : o.sub, size: p ? 18 : 40, x: r.x + i * (cardW + gap), y: r.y, w: cardW, h: cardH,
    }));
    const mainY = r.y + r.h - mainH;
    if (note) out.push({ k: 'text', text: note, size: p ? 14 : 31, color: 'hi', bold: true, align: 'center', x: r.x, y: mainY - noteH - gap / 2, w: r.w, h: noteH });
    if (main) out.push({ k: 'button', name: 'BtnRivalMain', style: 'gold', ...main, size: p ? 19 : 40, x: r.x, y: mainY, w: r.w, h: mainH });
}

export interface RivalSceneButton { name: string; action: string; label: string; sub?: string; gold: boolean; disabled?: boolean }
export interface RivalScene {
    title: string; sub: string; back: string; stock: readonly RivalStock[];
    leaderId: string; speaker: string; say: string;
    rows: readonly RivalStock[]; note: string; buttons: readonly RivalSceneButton[];
    /** 多一句要緊的事（可換行）；沒給版面不變 */
    notice?: string;
}

/** 一個人站在面前說一句話：結盟成功、使者來訪 */
export function rivalScene(width: number, height: number, s: RivalScene, insets?: UxInsets): { frame: UxFrame; items: UxItem[] } {
    const f = uxFrame(width, height, insets);
    const p = f.portrait;
    const { safe } = f;
    const out = uxBackdrop(f, RIVAL_BG, 0.6);
    const side = p ? 14 : 40;
    const x = p ? safe.x + side : safe.x + safe.w * 0.46;
    const w = safe.x + safe.w - side - x;
    const gap = p ? 12 : 26;
    const buttonH = p ? 60 : 120;
    const rowH = p ? 32 : 66;
    const sayH = p ? 88 : 200;
    const noteH = s.note ? (p ? 30 : 60) : 0;
    const tableH = s.rows.length ? s.rows.length * rowH + (p ? 12 : 24) : 0;
    const noticeSize = p ? 15 : 32;
    const noticeH = s.notice ? Math.ceil(uxLineCount(s.notice, noticeSize, w - 16) * noticeSize * UX_LINE) + (p ? 8 : 16) : 0;
    const blockH = sayH + gap + (tableH ? tableH + gap : 0) + (noteH ? noteH + gap : 0) + (noticeH ? noticeH + gap : 0) + buttonH;
    const top = safe.y + (p ? 70 : 146);
    const bottom = safe.y + safe.h - (p ? 16 : 40);
    const sayY = p ? bottom - blockH : top + Math.max(0, (bottom - top - blockH) / 2);

    const room = p ? sayY - 12 - top : f.h - top;
    const heroH = p ? Math.min(safe.w * 1.7, room * 1.3) : room * 1.15;
    const heroTop = p ? Math.max(top, sayY - 12 - heroH) : top;
    out.push(uxHero(s.leaderId, safe.x + safe.w * (p ? 0.5 : 0.24), heroTop + heroH, heroH));
    if (p) out.push({ k: 'box', style: 'panel', x: -2, y: sayY - 12, w: f.w + 4, h: f.h - sayY + 34 });
    rivalHeader(f, out, s);
    uxSay(f, out, { x, y: sayY, w, h: sayH }, s.speaker, s.say);
    let y = sayY + sayH + gap;
    if (tableH) {
        const pad = p ? 14 : 28;
        out.push({ k: 'box', style: 'row', x, y, w, h: tableH });
        s.rows.forEach((row, i) => {
            const line = { y: y + (p ? 6 : 12) + i * rowH, h: rowH };
            out.push(
                { k: 'text', text: row.label, size: p ? 14 : 32, color: 'dim', x: x + pad, w: w * 0.4 - pad, ...line },
                { k: 'text', text: row.value, size: p ? 15 : 34, color: 'hi', bold: true, align: 'right', x: x + w * 0.4, w: w * 0.6 - pad, ...line },
            );
        });
        y += tableH + gap;
    }
    if (noteH) {
        if (!p) out.push({ k: 'box', style: 'panel', x, y, w, h: noteH });
        out.push({ k: 'text', text: s.note, size: p ? 14 : 30, color: 'cream', align: 'center', x: x + 4, y, w: w - 8, h: noteH });
        y += noteH + gap;
    }
    if (s.notice) {
        if (!p) out.push({ k: 'box', style: 'panel', x, y, w, h: noticeH });
        out.push({ k: 'text', text: s.notice, size: noticeSize, color: 'hi', bold: true, align: 'center', wrap: true, x: x + 8, y: y + (p ? 4 : 8), w: w - 16, h: noticeH - (p ? 8 : 16) });
        y += noticeH + gap;
    }
    // 兩顆按鈕時，左邊是婉拒、窄一點
    const share = s.buttons.length === 1 ? [1] : [0.4, 0.6];
    const usable = w - gap * (s.buttons.length - 1);
    let bx = x;
    s.buttons.forEach(({ gold, ...b }, i) => {
        const bw = usable * share[i];
        out.push({ k: 'button', ...b, style: gold ? 'gold' : 'dark', size: p ? 18 : 40, x: bx, y, w: bw, h: buttonH });
        bx += bw + gap;
    });
    return { frame: f, items: out };
}
