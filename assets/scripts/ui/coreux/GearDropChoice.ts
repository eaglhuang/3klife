// @spec-source → 武將背包（倉庫）系統.md §「裝備品質與來源」
/**
 * GearDropChoice — 勝仗撿到裝備的二選一彈窗（預覽版加 ?gearDrop=1 才開）。
 * 外框、按鈕用 ui/kit 共用元件；收進倉庫與改選由 GameSession 做。
 */
import type { Label, Node } from 'cc';
import { PREVIEW } from 'cc/env';
import { gearDropEnabled, type BattleGearOffer } from '../../core/systems/BattleGearDrop';
import { gearDefinitionOf } from '../../core/systems/GearDefinitions';
import { mountUiButton, type UiButtonHandle } from '../kit/UiButton';
import { mountUiPopup } from '../kit/UiPopup';
import { showUiToast } from '../kit/UiStatus';
import { uiInk, uiLabel, uiMaterial, uiPx, uiString, uiWrite } from '../kit/UiKitNodes';
import type { UiText } from '../kit/UiKitTypes';
import { WAREHOUSE_TEXT } from './WarehouseText';

export function gearDropOn(): boolean {
    return gearDropEnabled(PREVIEW, (globalThis as { location?: { search?: string } }).location?.search);
}

export const GEAR_DROP_TEXT = Object.freeze({
    'ui.gear_drop.title': '撿到裝備（二選一）',
    'ui.gear_drop.hint': '沒選就離開，會留下第一件。',
    'ui.gear_drop.full': '倉庫已經滿了，這件照樣收下。',
    'ui.gear_drop.name': '{0}',
    'ui.gear_drop.slot': '部位：{0}',
    'ui.gear_drop.quality': '品質：{0}',
    'ui.gear_drop.take': '拿這件',
    'ui.gear_drop.got': '收進倉庫：{0}',
    'ui.gear_drop.kept': '換不了，倉庫裡保留第一件。',
} as const);

function text(key: keyof typeof GEAR_DROP_TEXT, ...args: string[]): UiText {
    return { key, zhTW: GEAR_DROP_TEXT[key], args };
}

/** onPick(1) 要回傳有沒有換成；選第一件不用動倉庫 */
export function openGearDropChoice(parent: Node, offer: BattleGearOffer, onPick: (index: 0 | 1) => boolean): void {
    const names = offer.candidates.map((c) => gearDefinitionOf(c.Gear_ID)?.name ?? c.Gear_ID ?? '');
    const labels: Label[] = [];
    let buttons: UiButtonHandle[] = [];
    let alive = true;

    const popup = mountUiPopup(parent, {
        key: 'battle.gearDrop', size: 'medium', title: text('ui.gear_drop.title'), close: { corner: false, mask: false },
    }, (event) => { if (event.type === 'relayout') render(); });

    function pick(index: 0 | 1): void {
        if (!alive) return;
        alive = false;
        const done = index === 0 || onPick(index);
        popup.destroy();
        showUiToast({
            text: done ? text('ui.gear_drop.got', names[index]) : text('ui.gear_drop.kept'),
            tone: done ? 'success' : 'warning', keepIfCovered: true,
        });
    }

    function write(i: number, value: UiText, x: number, y: number, w: number, h: number): void {
        const label = labels[i] ?? (labels[i] = uiLabel(popup.content, `Line${i}`));
        uiWrite(label, uiString(value), { x, y, w, h }, 14);
        uiInk(label, uiMaterial(popup.node), false);
    }

    function render(): void {
        if (!alive || !popup.node.isValid) return;
        for (const button of buttons) button.destroy();
        buttons = [];
        const { width, height } = popup.contentSize();
        const line = uiPx(22);
        const gap = uiPx(8);
        const column = (width - gap) / 2;
        const top = height / 2 - line / 2;
        write(0, text(offer.overflow ? 'ui.gear_drop.full' : 'ui.gear_drop.hint'), 0, top, width, line);
        if (offer.overflow) write(1, text('ui.gear_drop.hint'), 0, top - line, width, line);
        const cardTop = top - line * (offer.overflow ? 2 : 1) - gap;
        offer.candidates.forEach((candidate, i) => {
            const def = gearDefinitionOf(candidate.Gear_ID);
            const x = (i === 0 ? -1 : 1) * (column + gap) / 2;
            const slotKey = `ui.warehouse.slot.${def?.slot}` as keyof typeof WAREHOUSE_TEXT;
            const slot = uiString({ key: slotKey, zhTW: WAREHOUSE_TEXT[slotKey] });
            write(2 + i * 3, text('ui.gear_drop.name', names[i]), x, cardTop, column, line);
            write(3 + i * 3, text('ui.gear_drop.slot', slot), x, cardTop - line, column, line);
            write(4 + i * 3, text('ui.gear_drop.quality', String(candidate.Quality)), x, cardTop - line * 2, column, line);
            const button = mountUiButton(popup.content, {
                id: `battle.gearDrop${i}`, role: 'secondary', text: text('ui.gear_drop.take'),
            }, (event) => { if (event.type === 'press') pick(i as 0 | 1); });
            button.place(x, cardTop - line * 3 - gap - uiPx(22), column, uiPx(44));
            buttons.push(button);
        });
    }

    render();
}
