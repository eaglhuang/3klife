// @spec-source → 太守府新畫面（PROG-2-12409），設計圖 橫式／直式 01～04；領地治理系統.md §E
/**
 * GovernorHallLayout — 太守府的內容與排版（純 TS）：人口民心、這一季進來多少、升級前後對照、升級確認。
 * 費用、格數、人口上限、產出全部沿用既有規則，這裡不重算。
 *
 * Unity 對照：Presenter 加兩份 RectTransform 佈局，輸出給 UxPainter 畫。
 */
import { troopCapOfLevel } from '../../core/systems/ResourceCap';
import { MORALE_GROWTH_PIVOT, populationCapOf } from '../../core/systems/CityEconomy';
import { formatThousands as num } from '../../core/systems/FoodLabelText';
import { turnsToFullTroops, type GovernorSnapshot } from '../../core/systems/GovernorHallView';
import { maxTaskSlotsForLevel, TERRITORY_MAX_LEVEL, territoryUpgradeCost } from '../../core/systems/TerritoryUpgrade';
import type { GovernorHallT } from './GovernorHallText';
import type { MoraleUnrestView } from '../../core/systems/MoraleUnrestWarning';
import { uxConfirm, uxStock, uxStockWidth } from './UxConfirm';
import { uxBackdrop, uxFrame, uxHeader, uxLineCount, uxTextWidth, UX_LINE, type UxFrame, type UxInsets, type UxItem, type UxRect } from './UxDraw';

export const GOVERNOR_HALL_BG = 'life/scenes/gov_office';

export interface GovernorHallState {
    snapshot: GovernorSnapshot;
    level: number;
    /** 已排好、這一季過完生效的等級 */
    pendingLevel: number | null;
    /** 付升級費用的那個錢包，與大廳上方同一個數字 */
    gold: number;
    food: number;
    /** 這一季已經做過的內政；還沒做為 null */
    seasonTask: string | null;
    /** 民心預警（預設關，不給就照舊）；line 是民心格下面那一行 */
    unrest?: { view: MoraleUnrestView; line: string } | null;
}

/** 主按鈕：升級、黃金不夠去征伐（打贏一場至少 500，是最快的來源，不限這一季做過內政沒有）、糧草不夠去種田；null＝這一頁沒有別的事要做 */
export type GovernorHallAction = 'upgrade' | 'campaign' | 'farming' | null;

export function governorHallAction(s: GovernorHallState): GovernorHallAction {
    if (s.pendingLevel !== null || s.level >= TERRITORY_MAX_LEVEL) return null;
    const cost = territoryUpgradeCost(s.level + 1);
    if (s.gold >= cost.gold && s.food >= cost.food) return 'upgrade';
    if (s.gold < cost.gold) return 'campaign';
    return s.seasonTask === null ? 'farming' : null;
}

function moraleHint(s: GovernorHallState, t: GovernorHallT): string {
    const { morale, population } = s.snapshot;
    const pivot = String(MORALE_GROWTH_PIVOT);
    if (morale === null) return '';
    if (morale < MORALE_GROWTH_PIVOT) return t('ui.governor.ux.morale_down', pivot);
    if (morale === MORALE_GROWTH_PIVOT) return t('ui.governor.ux.morale_same', pivot);
    return (population ?? 0) >= populationCapOf(s.level) ? t('ui.governor.ux.morale_full') : t('ui.governor.ux.morale_up', pivot);
}

export interface GovernorIncome { label: string; sub: string; value: string }

/** 黃金、糧草、城裡的兵：這一季進來多少、怎麼來的 */
export function governorIncomes(s: GovernorHallState, t: GovernorHallT): GovernorIncome[] {
    const { gold, food, cityTroops } = s.snapshot;
    const base = gold?.base ?? 0;
    const bonus = gold?.populationBonus ?? 0;
    const turns = turnsToFullTroops(cityTroops.current, cityTroops.cap, cityTroops.recruitPerTurn);
    return [
        {
            label: t('ui.domestic.res.gold'), value: num(base + bonus),
            sub: base <= 0 ? t(s.seasonTask === null ? 'ui.governor.ux.gold_none' : 'ui.governor.ux.gold_other')
                : bonus > 0 ? t('ui.governor.ux.gold_done_bonus', num(base), num(bonus)) : t('ui.governor.ux.gold_done', num(base)),
        },
        {
            label: t('ui.domestic.res.food'), value: num(food.base + food.populationBonus),
            sub: food.populationBonus > 0 ? t('ui.governor.ux.food_bonus', num(food.base), num(food.populationBonus)) : t('ui.governor.ux.food_base', num(food.base)),
        },
        {
            label: t('ui.governor.ux.troops'), value: `${num(cityTroops.current)}／${num(cityTroops.cap)}`,
            sub: turns === 0 ? t('ui.governor.ux.troops_full') : turns === null ? t('ui.governor.ux.troops_stop') : t('ui.governor.ux.troops_wait', num(cityTroops.recruitPerTurn), String(turns)),
        },
    ];
}

function drawStats(p: boolean, out: UxItem[], r: UxRect, s: GovernorHallState, t: GovernorHallT): void {
    const gap = p ? 9 : 18;
    const w = (r.w - gap) / 2;
    const { population, morale } = s.snapshot;
    const stats = [
        { label: t('ui.governor.ux.population'), value: population, sub: t('ui.governor.ux.population_max', num(populationCapOf(s.level))) },
        { label: t('ui.governor.ux.morale'), value: morale, sub: s.unrest?.line ?? moraleHint(s, t) },
    ];
    stats.forEach((stat, i) => {
        const x = r.x + i * (w + gap);
        const line = { x: x + 4, w: w - 8, align: 'center' as const };
        out.push(
            { k: 'box', style: 'row', x, y: r.y, w, h: r.h },
            { k: 'text', text: stat.label, size: p ? 14 : 32, color: 'dim', bold: true, ...line, y: r.y + r.h * 0.05, h: r.h * 0.27 },
            { k: 'text', text: stat.value === null ? '—' : num(stat.value), size: p ? 25 : 54, color: 'hi', bold: true, ...line, y: r.y + r.h * 0.32, h: r.h * 0.38 },
            { k: 'text', text: stat.sub, size: p ? 13 : 29, color: 'cream', ...line, y: r.y + r.h * 0.71, h: r.h * 0.24 },
        );
    });
}

function drawIncomes(p: boolean, out: UxItem[], r: UxRect, rowH: number, gap: number, rows: readonly GovernorIncome[]): void {
    const pad = p ? 15 : 30;
    const labelH = p ? 22 : 46;
    const subSize = p ? 13 : 29;
    const valueSize = p ? 21 : 46;
    rows.forEach((row, i) => {
        const y = r.y + i * (rowH + gap);
        const valueW = Math.ceil(uxTextWidth(row.value, valueSize) + valueSize * 0.4);
        const subW = r.w - pad * 2 - valueW;
        const subH = subSize * UX_LINE * uxLineCount(row.sub, subSize, subW);
        const top = y + (rowH - labelH - subH) / 2;
        out.push(
            { k: 'box', style: 'row', x: r.x, y, w: r.w, h: rowH },
            { k: 'text', text: row.label, size: p ? 15 : 33, color: 'cream', bold: true, x: r.x + pad, y: top, w: subW, h: labelH },
            { k: 'text', text: row.sub, size: subSize, color: 'dim', wrap: true, valign: 'top', x: r.x + pad, y: top + labelH, w: subW, h: subH + 2 },
            { k: 'text', text: row.value, size: valueSize, color: 'hi', bold: true, align: 'right', x: r.x + r.w - pad - valueW, y, w: valueW, h: rowH },
        );
    });
}

function drawUpgrade(f: UxFrame, out: UxItem[], r: UxRect, s: GovernorHallState, t: GovernorHallT): void {
    const p = f.portrait;
    const max = s.level >= TERRITORY_MAX_LEVEL;
    const target = max ? s.level : s.pendingLevel ?? s.level + 1;
    const cost = territoryUpgradeCost(target);
    const padX = p ? 15 : 38;
    const { x, w } = { x: r.x + padX, w: r.w - padX * 2 };
    // 直屏貼底：多畫一截藏在畫面外，只看得到上面兩個圓角
    out.push({ k: 'box', style: 'panel', ...(p ? { ...r, x: -2, w: f.w + 4, h: f.h - r.y + 20 } : r) });
    out.push({ k: 'text', text: max ? t('ui.governor.ux.max') : t('ui.governor.ux.next', String(target)), size: p ? 17 : 38, color: 'hi', bold: true, x, y: r.y + (p ? 8 : 20), w, h: p ? 28 : 60 });

    const lineH = p ? 34 : 84;
    const right = x + w;
    const size = p ? 14 : 33;
    const valueW = Math.ceil(uxTextWidth('100,000', size) + 4);
    const toW = p ? 40 : 62;
    const rows = [
        { label: t('ui.governor.ux.slots'), now: t('ui.governor.ux.slots_value', String(maxTaskSlotsForLevel(s.level))), then: t('ui.governor.ux.slots_value', String(maxTaskSlotsForLevel(target))) },
        { label: t('ui.governor.ux.population_cap'), now: num(populationCapOf(s.level)), then: num(populationCapOf(target)) },
        { label: max ? t('ui.governor.ux.troops_cap') : t('ui.governor.ux.troops_cap_gain', num(troopCapOfLevel(target) - troopCapOfLevel(s.level))), now: num(troopCapOfLevel(s.level)), then: num(troopCapOfLevel(target)) },
    ];
    rows.forEach((row, i) => {
        const y = r.y + (p ? 38 : 88) + i * lineH;
        const h = lineH - 4;
        out.push({ k: 'text', text: row.label, size, color: 'dim', x, y, w: w - valueW * 2 - toW, h });
        if (!max) {
            out.push({ k: 'text', text: row.now, size, color: 'cream', bold: true, align: 'right', x: right - valueW * 2 - toW, y, w: valueW, h });
            out.push({ k: 'text', text: t('ui.governor.ux.to'), size: p ? 13 : 30, color: 'dim', align: 'center', x: right - valueW - toW, y, w: toW, h });
        }
        out.push({ k: 'text', text: row.then, size, color: 'hi', bold: true, align: 'right', x: right - valueW, y, w: valueW, h });
        out.push({ k: 'box', style: 'line', x, y: y + h, w, h: p ? 1 : 2 });
    });

    const action = governorHallAction(s);
    const buttonH = p ? 63 : 126;
    const button = { x, y: r.y + r.h - (p ? 16 : 36) - buttonH, w, h: buttonH };
    const noteH = p ? 21 : 46;
    const notes = (lines: readonly string[]): void => lines.forEach((text, i) => {
        const last = i > 0;
        out.push({ k: 'text', text, size: p ? 14 : 30, color: last ? 'hi' : 'dim', bold: last, align: 'center', x, y: button.y - (p ? 6 : 14) - (lines.length - i) * noteH, w, h: noteH });
    });
    if (s.pendingLevel !== null) {
        out.push({ k: 'box', style: 'paper', ...button });
        [t('ui.governor.ux.pending1'), t('ui.governor.ux.pending2', String(s.pendingLevel))].forEach((text, i) => {
            out.push({ k: 'text', text, size: p ? 16 : 35, color: 'ink', bold: true, align: 'center', x: x + 6, y: button.y + buttonH * (0.08 + i * 0.42), w: w - 12, h: buttonH * 0.42 });
        });
    } else if (action === 'upgrade') {
        notes([t('ui.governor.ux.when')]);
        out.push({ k: 'button', name: 'BtnGovernorMain', action: 'main', style: 'gold', label: t('ui.governor.ux.upgrade', String(target)), sub: t('ui.governor.ux.cost', num(cost.gold), num(cost.food)), size: p ? 19 : 40, ...button });
    } else if (!max) {
        const gold = Math.max(0, cost.gold - s.gold);
        const food = Math.max(0, cost.food - s.food);
        notes([
            t('ui.governor.ux.need', num(cost.gold), num(cost.food)),
            gold > 0 && food > 0 ? t('ui.governor.ux.short_both', num(gold), num(food)) : t('ui.governor.ux.short', t(gold > 0 ? 'ui.domestic.res.gold' : 'ui.domestic.res.food'), num(gold || food)),
        ]);
        if (action) out.push({ k: 'button', name: 'BtnGovernorMain', action: 'main', style: 'gold', label: t(`ui.governor.ux.go_${action}`), sub: t(`ui.governor.ux.go_${action}_sub`), size: p ? 19 : 40, ...button });
    }
}

/** confirming＝正在問「要不要升級」 */
export function governorHallScreen(width: number, height: number, s: GovernorHallState, confirming: boolean, t: GovernorHallT, insets?: UxInsets): { frame: UxFrame; items: UxItem[] } {
    const f = uxFrame(width, height, insets);
    const p = f.portrait;
    const { safe } = f;
    const out = uxBackdrop(f, GOVERNOR_HALL_BG, 0.6);
    const stock = [{ label: t('ui.domestic.res.gold'), value: num(s.gold) }, { label: t('ui.domestic.res.food'), value: num(s.food) }];
    const top = uxHeader({ ...f, safe: { ...safe, w: safe.w - uxStockWidth(f, stock) } }, out, {
        back: t('life.panel.backToLobby'), backName: 'BtnGovernorBack', title: t('ui.governor.title'), sub: t('ui.governor.ux.level', String(s.level)),
    });
    uxStock(f, out, stock);

    const side = p ? 12 : 28;
    const bottom = safe.y + safe.h - (p ? 0 : 28);
    const left = { x: safe.x + side, w: p ? safe.w - side * 2 : Math.round((safe.w - side * 3) * 0.572) };
    const statH = p ? 80 : 168;
    const headH = p ? 28 : 54;
    const gap = p ? 7 : 16;
    drawStats(p, out, { ...left, y: top, h: statH }, s, t);
    const headY = top + statH + gap;
    const headSize = p ? 17 : 36;
    const headPad = p ? 10 : 20;
    const headW = uxTextWidth(t('ui.governor.ux.income'), headSize) + headPad * 2;
    out.push({ k: 'box', style: 'panel', x: left.x, y: headY, w: headW, h: headH });
    out.push({ k: 'text', text: t('ui.governor.ux.income'), size: headSize, color: 'hi', bold: true, x: left.x + headPad, y: headY, w: headW - headPad, h: headH });
    const listY = headY + headH + (p ? 4 : gap);
    const rowH = p ? 70 : (bottom - listY - gap * 2) / 3;
    drawIncomes(p, out, { ...left, y: listY, h: 0 }, rowH, gap, governorIncomes(s, t));

    const listBottom = listY + rowH * 3 + gap * 2;
    const panelH = p ? Math.min(292, bottom - listBottom - 8) : bottom - top;
    drawUpgrade(f, out, p ? { x: safe.x, y: bottom - panelH, w: safe.w, h: panelH } : { x: left.x + left.w + side, y: top, w: safe.w - side * 3 - left.w, h: panelH }, s, t);

    if (confirming && governorHallAction(s) === 'upgrade') {
        const cost = territoryUpgradeCost(s.level + 1);
        uxConfirm(f, out, {
            title: t('ui.governor.ux.confirm', String(s.level + 1)), no: t('ui.governor.ux.no'), yes: t('ui.governor.ux.yes'),
            lines: [t('ui.governor.ux.confirm1', num(cost.gold), num(cost.food)), t('ui.governor.ux.confirm2')],
        });
    }
    return { frame: f, items: out };
}
