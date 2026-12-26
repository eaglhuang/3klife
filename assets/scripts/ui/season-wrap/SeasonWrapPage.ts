// @spec-source → docs/ui-ux/spec-1227b.md 第二節；換季合一頁-接口設計.md
/**
 * SeasonWrapPage — 換季合一頁：頁首與「收下」固定，中段捲動、就地展開。
 * 直版一欄；橫版左欄收入與亮點、右欄其餘。
 */
import { Node, Tween, tween, Vec2 } from 'cc';
import type { SeasonWrapItem } from '../../core/systems/SeasonWrap';
import {
    buildSeasonWrapSheet, seasonWrapBoxes, seasonWrapLine,
    type SeasonWrapBox, type SeasonWrapLine, type SeasonWrapSheet,
} from '../../core/systems/SeasonWrapPageModel';
import { GeneralRingAvatar } from '../components/GeneralRingAvatar';
import { MaterialPlate } from '../components/MaterialPlate';
import { mountUiButton } from '../kit/UiButton';
import { uiInk, uiLabel, uiMaterial, uiNode, uiPlace, uiPx, uiScroll, uiScrollSize, uiWrite, type UiScroll } from '../kit/UiKitNodes';
import type { UiText } from '../kit/UiKitTypes';
import { mountUiPopup, type UiPopupHandle } from '../kit/UiPopup';

/** 轉向、重畫、重開都沿用的畫面狀態 */
export interface SeasonWrapUiState {
    toggled: Set<string>;
    scroll: { left: number; right: number };
    /** 數字牌跳過一次就不再跳 */
    counted: boolean;
}

export interface SeasonWrapPageView {
    seasonLabel: string;
    items: readonly SeasonWrapItem[];
    /** 收下後還要決定幾件事 */
    pending: number;
    state: SeasonWrapUiState;
    onAccept(): void;
}

const asText = (line: SeasonWrapLine): UiText => ({ key: line.key, zhTW: line.zhTW, args: [...line.args] });
const COUNT_SECONDS = 0.6;

export function mountSeasonWrapPage(parent: Node, view: SeasonWrapPageView, render: (text: UiText) => string): UiPopupHandle {
    const { state } = view;
    const say = (line: SeasonWrapLine): string => render(asText(line));
    let body: Node | null = null;
    let width = 0;
    let height = 0;
    let columns: Array<{ key: 'left' | 'right'; list: UiScroll }> = [];
    const counter = { t: state.counted ? 1 : 0 };

    const text = (host: Node, name: string, value: string, box: SeasonWrapBox, font: number, bold: boolean, wrap = false): ReturnType<typeof uiLabel> => {
        const label = uiLabel(host, name);
        uiWrite(label, value, box, font, wrap);
        uiInk(label, uiMaterial(host), bold);
        return label;
    };

    /** 一欄的內容往下疊；回傳用掉的高度 */
    const fill = (host: Node, sheet: SeasonWrapSheet, w: number, parts: ReadonlyArray<'money' | 'highlight' | 'rest'>): number => {
        const gap = uiPx(8);
        let used = 0;
        const take = (h: number): number => { const y = -used - h / 2; used += h + gap; return y; };

        if (parts.includes('money') && sheet.tiles.length) {
            const h = uiPx(56);
            const y = take(h);
            const each = (w - gap * (sheet.tiles.length - 1)) / sheet.tiles.length;
            const values = sheet.tiles.map((tile, i) => {
                const node = uiNode(host, `Tile_${tile.name}`);
                uiPlace(node, { x: -w / 2 + each / 2 + i * (each + gap), y, w: each, h });
                MaterialPlate.attach(node, { kind: 'info', material: uiMaterial(host) });
                text(node, 'Name', say(tile.label), { x: 0, y: uiPx(13), w: each, h: uiPx(18) }, 12, false);
                return { label: text(node, 'Value', '', { x: 0, y: -uiPx(9), w: each, h: uiPx(24) }, 18, true), value: tile.value };
            });
            const paint = (): void => values.forEach((v) => { if (v.label.isValid !== false) v.label.string = `+${Math.round(v.value * counter.t)}`; });
            paint();
            if (!state.counted) {
                state.counted = true;
                tween(counter).to(COUNT_SECONDS, { t: 1 }, { onUpdate: paint }).call(paint).start();
            }
        }

        if (parts.includes('highlight')) {
            for (const item of sheet.highlights) {
                const h = uiPx(56);
                const y = take(h);
                const face = item.generalId ? uiPx(56) : 0;
                if (item.generalId) {
                    const avatar = new GeneralRingAvatar(host, face);
                    avatar.node.setPosition(-w / 2 + face / 2, y, 0);
                    avatar.render({ generalId: item.generalId, tier: 0, gain: 0, gainText: '' });
                }
                text(host, 'Highlight', say(item.text), { x: face / 2 + gap / 2, y, w: w - face - gap, h }, 16, true, true);
            }
        }

        if (!parts.includes('rest')) return used;
        for (const row of sheet.annual) {
            const h = uiPx(56);
            const y = take(h);
            const node = uiNode(host, 'Annual');
            uiPlace(node, { x: 0, y, w, h });
            MaterialPlate.attach(node, { kind: 'info', material: uiMaterial(host) });
            text(node, 'Label', say(row.label), { x: -w * 0.15, y: 0, w: w * 0.62, h }, 16, false);
            text(node, 'Value', row.value, { x: w * 0.34, y: 0, w: w * 0.26, h }, 18, true);
        }
        for (const group of sheet.groups) {
            const h = uiPx(48);
            const y = take(h);
            const button = mountUiButton(host, { id: `seasonWrap.group.${group.id}`, role: 'secondary', text: { literal: `${say(group.title)}　${group.expanded ? '▲' : '▼'}` } }, (event) => {
                if (event.type !== 'press') return;
                if (state.toggled.has(group.id)) state.toggled.delete(group.id); else state.toggled.add(group.id);
                draw();
            });
            button.place(0, y, w, h);
            if (!group.expanded) continue;
            for (const line of group.lines) {
                const value = say(line.text);
                // 長句換行：每行約能放幾個全形字
                const perLine = Math.max(1, Math.floor(w / uiPx(16)));
                const lineH = uiPx(22) * Math.max(1, Math.ceil(Array.from(value).length / perLine));
                text(host, line.head ? 'Head' : 'Line', value, { x: 0, y: take(lineH), w, h: lineH }, 16, line.head, true);
            }
        }
        if (view.pending > 0) {
            const h = uiPx(32);
            text(host, 'Pending', say(seasonWrapLine('ui.season_wrap.pending', String(view.pending))), { x: 0, y: take(h), w, h }, 16, true);
        }
        return used;
    };

    const draw = (): void => {
        if (width <= 0 || !body) return;
        for (const column of columns) state.scroll[column.key] = column.list.scroll.getScrollOffset?.().y ?? state.scroll[column.key];
        body.destroyAllChildren();
        const sheet = buildSeasonWrapSheet(view.items, state.toggled);
        const boxes = seasonWrapBoxes(width, height, uiPx(1));
        const plan = boxes.right
            ? [{ key: 'left' as const, box: boxes.left, parts: ['money', 'highlight'] as const }, { key: 'right' as const, box: boxes.right, parts: ['rest'] as const }]
            : [{ key: 'left' as const, box: boxes.left, parts: ['money', 'highlight', 'rest'] as const }];
        columns = plan.map((column) => {
            const list = uiScroll(body!, `Column_${column.key}`);
            const holder = uiNode(list.content, 'Rows');
            const used = fill(holder, sheet, column.box.w, column.parts);
            uiScrollSize(list, column.box, used);
            const offset = Math.min(state.scroll[column.key], Math.max(0, used - column.box.h));
            if (offset > 0) list.scroll.scrollToOffset?.(new Vec2(0, offset), 0);
            return { key: column.key, list };
        });
        const accept = mountUiButton(body, { id: 'seasonWrap.accept', role: 'primary', text: asText(seasonWrapLine('ui.season_wrap.accept')) }, (event) => {
            if (event.type !== 'press') return;
            Tween.stopAllByTarget(counter);
            view.onAccept();
        });
        accept.place(boxes.button.x, boxes.button.y, boxes.button.w, boxes.button.h);
    };

    const popup = mountUiPopup(parent, {
        key: 'seasonWrap', size: 'full', title: asText(seasonWrapLine('ui.season_wrap.title', view.seasonLabel)),
        close: { corner: false, mask: false }, back: false,
    }, (event) => {
        if (event.type === 'relayout') { width = event.width; height = event.height; draw(); }
    });
    body = uiNode(popup.content, 'SeasonWrapBody');
    ({ width, height } = popup.contentSize());
    draw();
    return popup;
}
