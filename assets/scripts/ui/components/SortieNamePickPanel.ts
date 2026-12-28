/**
 * SortieNamePickPanel — 參謀官／副官點名直選（預覽版加 ?sortieNamePick=1 才開）。
 * 外框、名字鈕、翻頁、返回鍵都用 ui/kit 共用元件；資格與寫入全交給 SortieFormationActions（舊控制器）。
 */
import type { Label, Node } from 'cc';
import { PREVIEW } from 'cc/env';
import { mountBackButton, type UiBackButtonHandle } from '../kit/UiBackButton';
import { mountUiButton, type UiButtonHandle } from '../kit/UiButton';
import { mountUiPopup } from '../kit/UiPopup';
import { uiInk, uiLabel, uiMaterial, uiPx, uiString, uiWrite } from '../kit/UiKitNodes';
import type { UiButtonView, UiText } from '../kit/UiKitTypes';
import type { SortieFormationActions } from '../core/SortieFormationActions';

/** 只有預覽版且網址帶 sortieNamePick=1 才用點名面板 */
export function sortieNamePickEnabled(
    preview: boolean = PREVIEW,
    search: string = (globalThis as { location?: { search?: string } }).location?.search ?? '',
): boolean {
    return preview && /[?&]sortieNamePick=1(&|$)/.test(search);
}

export interface SortieNamePickDeps {
    title: UiText;
    slot: number;
    actions: Pick<SortieFormationActions, 'candidatesOf' | 'onChoose'>;
    /** 目前擔任這個位置的人；沒派為 null */
    currentId(): string | null;
    /** 選定後的通知文字（被拒絕的原因）；成功為空字串 */
    notice(): string;
    /** 選了之後讓編制頁重畫 */
    onChosen(): void;
    /** 按返回鍵收掉面板 */
    onClose(): void;
}

export interface SortieNamePickHandle {
    readonly node: Node;
    refresh(): void;
    close(): void;
}

const CELL_MIN_CSS = 120;
const CELL_CSS = 44;
const GAP_CSS = 8;
const NOTICE_CSS = 24;

export function openSortieNamePick(parent: Node, deps: SortieNamePickDeps): SortieNamePickHandle {
    let buttons: UiButtonHandle[] = [];
    let back: UiBackButtonHandle | null = null;
    let noticeLabel: Label | null = null;
    let notice = '';
    /** null＝還沒翻過，停在現任那一頁 */
    let page: number | null = null;
    let alive = true;

    const popup = mountUiPopup(parent, {
        key: 'sortie.namePick', size: 'full', title: deps.title, close: { corner: false, mask: false }, back: false,
    }, (event) => {
        if (event.type !== 'relayout') return;
        mountBack();
        render();
    });

    const close = (): void => {
        if (!alive) return;
        alive = false;
        popup.destroy();
    };

    function mountBack(): void {
        back?.destroy();
        back = mountBackButton(popup.node, () => { close(); deps.onClose(); }, 'sortie.nameBack');
    }

    function add(view: UiButtonView, onPress: () => void, x: number, y: number, w: number): void {
        const button = mountUiButton(popup.content, view, (event) => { if (alive && event.type === 'press') onPress(); });
        button.place(x, y, w, uiPx(CELL_CSS));
        buttons.push(button);
    }

    function render(): void {
        if (!alive || !popup.node.isValid) return;
        for (const button of buttons) button.destroy();
        buttons = [];
        const { width, height } = popup.contentSize();
        const gap = uiPx(GAP_CSS);
        const rowH = uiPx(CELL_CSS);
        const noticeH = uiPx(NOTICE_CSS);
        const list = deps.actions.candidatesOf(deps.slot);
        const current = deps.currentId();

        const cols = Math.max(2, Math.floor((width + gap) / (uiPx(CELL_MIN_CSS) + gap)));
        const rowsIn = (h: number): number => Math.max(1, Math.floor((h + gap) / (rowH + gap)));
        const gridH = height - noticeH - gap;
        const paged = list.length > cols * rowsIn(gridH);
        const perPage = cols * rowsIn(paged ? gridH - rowH - gap : gridH);
        const pages = Math.max(1, Math.ceil(list.length / perPage));
        const held = Math.max(0, list.findIndex((c) => c.id === current));
        const shown = Math.min(pages - 1, page ?? Math.floor(held / perPage));

        if (!noticeLabel) noticeLabel = uiLabel(popup.content, 'Notice');
        uiWrite(noticeLabel, notice, { x: 0, y: height / 2 - noticeH / 2, w: width, h: noticeH }, 14);
        uiInk(noticeLabel, uiMaterial(popup.node), false);

        const cellW = (width - gap * (cols - 1)) / cols;
        const top = height / 2 - noticeH - gap - rowH / 2;
        list.slice(shown * perPage, (shown + 1) * perPage).forEach((candidate, i) => {
            const selected = candidate.id === current;
            const name: UiText = candidate.id === null ? { key: 'sortie.none', zhTW: '不派' } : { literal: candidate.name };
            const text: UiText = selected ? { key: 'sortie.namePick.current', zhTW: '{0}（現任）', args: [uiString(name)] } : name;
            add({ id: `sortie.name.cell${i}`, role: selected ? 'primary' : 'secondary', text, selected }, () => {
                deps.actions.onChoose(deps.slot, candidate.id);
                notice = deps.notice();
                page = shown;
                deps.onChosen();
                render();
            }, -width / 2 + cellW / 2 + (i % cols) * (cellW + gap), top - Math.floor(i / cols) * (rowH + gap), cellW);
        });

        if (!paged) return;
        const turnW = Math.min(uiPx(CELL_MIN_CSS), (width - gap) / 2);
        const bottom = -height / 2 + rowH / 2;
        const turn = (step: number): void => { page = (shown + step + pages) % pages; render(); };
        add({ id: 'sortie.name.prev', role: 'tertiary', text: { key: 'combo.prev', zhTW: '上一頁' } }, () => turn(-1), -width / 2 + turnW / 2, bottom, turnW);
        add({ id: 'sortie.name.next', role: 'tertiary', text: { key: 'combo.next', zhTW: '下一頁' } }, () => turn(1), width / 2 - turnW / 2, bottom, turnW);
    }

    mountBack();
    render();
    return { node: popup.node, refresh: render, close };
}
