/**
 * GeneralRosterChipRow — 名冊上方的篩選鈕列（掛載輔助）。
 *
 * - 鈕只用 kit 的 mountUiButton；點擊只回報篩選代號，不在這裡掛任何 click handler。
 * - 文字全走 i18n（key 與繁中備援見 i18n-requests/1228-c-roster-filter.json）。
 * - 篩選判定與計數不在這裡：見 ui/core/GeneralRosterFilter.ts。
 */
import { Label, Node, UITransform, Widget } from 'cc';
import { services } from '../../core/managers/ServiceLoader';
import { parseSeasonPayrollConfig } from '../../core/economy/SeasonPayrollRule';
import { parsePayrollStatusUiParams } from '../../core/economy/PayrollStatusView';
import { mountUiButton, type UiButtonHandle } from '../kit/UiButton';
import { uiLabel, uiWrite } from '../kit/UiKitNodes';
import { UI_KIT } from '../kit/UiKitLogic';
import { currentScreenCssScale } from '../core/ReadableText';
import type { UiButtonView, UiText } from '../kit/UiKitTypes';
import {
    ROSTER_CHIP_GAP, ROSTER_CHIP_IDS, rosterChipGrid,
    type RosterChipId, type RosterPayrollRules,
} from '../core/GeneralRosterFilter';

const ROW_NAME = 'RosterChipRow';
const EMPTY_NAME = 'RosterFilterEmpty';
const LABEL_KEYS: Record<RosterChipId, { key: string; zhTW: string }> = {
    all: { key: 'ui.general.roster_filter.all', zhTW: '全部' },
    sortie: { key: 'ui.general.roster_filter.sortie', zhTW: '可出戰' },
    academyOrMission: { key: 'ui.general.roster_filter.academy_or_mission', zhTW: '忙碌中' },
    arrearsOrLeaving: { key: 'ui.general.roster_filter.arrears_or_leaving', zhTW: '欠薪或快離職' },
    emptyTally: { key: 'ui.general.roster_filter.empty_tally', zhTW: '有空格沒裝虎符' },
};
const EMPTY_TEXT = { key: 'ui.general.roster_filter.empty', zhTW: '沒有符合這個篩選的武將，點「全部」看整份名冊。' };

export interface RosterChipRowView {
    readonly selected: RosterChipId;
    readonly counts: Record<RosterChipId, number>;
    /** 目前篩選沒有任何武將時顯示的一句話 */
    readonly showEmpty: boolean;
    /** 篩選列的頂端與名冊列表的頂端（設計單位，相對 listPanel） */
    readonly top: number;
    readonly listTop: number;
    readonly width: number;
}

export interface RosterChipRowHandle {
    update(view: RosterChipRowView): void;
    destroy(): void;
}

/** 掛在 listPanel 下；onSelect 只會收到篩選代號 */
export function mountRosterChipRow(listPanel: Node, onSelect: (chip: RosterChipId) => void): RosterChipRowHandle {
    const row = new Node(ROW_NAME);
    row.layer = listPanel.layer;
    listPanel.addChild(row);
    row.addComponent(UITransform);
    const widget = row.addComponent(Widget);
    widget.isAlignLeft = true;
    widget.isAlignRight = true;
    widget.isAlignTop = true;

    const empty = new Node(EMPTY_NAME);
    empty.layer = listPanel.layer;
    listPanel.addChild(empty);
    empty.addComponent(UITransform);
    const emptyWidget = empty.addComponent(Widget);
    emptyWidget.isAlignTop = true;
    emptyWidget.isAlignLeft = true;
    emptyWidget.isAlignRight = true;
    const emptyLabel: Label = uiLabel(empty, 'Text');

    const buttons = new Map<RosterChipId, UiButtonHandle>();
    let view: RosterChipRowView | null = null;
    let alive = true;

    const labelOf = (chip: RosterChipId): string => services().i18n.tr(LABEL_KEYS[chip].key, LABEL_KEYS[chip].zhTW);
    const buttonView = (chip: RosterChipId, v: RosterChipRowView): UiButtonView => {
        const text: UiText = { key: 'ui.general.roster_filter.chip', zhTW: '{0} {1}', args: [labelOf(chip), String(v.counts[chip])] };
        return { id: `general.roster_filter.${chip}`, role: 'secondary', text, selected: v.selected === chip };
    };

    const draw = (): void => {
        if (!alive || !view) return;
        const v = view;
        widget.top = v.top;
        widget.updateAlignment();
        const grid = rosterChipGrid(v.width, ROSTER_CHIP_IDS.length, currentScreenCssScale(), ROSTER_CHIP_GAP);
        row.getComponent(UITransform)?.setContentSize(v.width, grid.height);
        ROSTER_CHIP_IDS.forEach((chip, i) => {
            const handle = buttons.get(chip);
            if (!handle) return;
            const slot = grid.slots[i];
            handle.place(slot.x, slot.y, slot.width, grid.chipHeight);
            handle.update(buttonView(chip, v));
        });
        emptyWidget.top = v.listTop + 24;
        emptyWidget.updateAlignment();
        empty.active = v.showEmpty;
        empty.getComponent(UITransform)?.setContentSize(v.width, UI_KIT.bodyFont * 3);
        uiWrite(emptyLabel, services().i18n.tr(EMPTY_TEXT.key, EMPTY_TEXT.zhTW), { x: 0, y: 0, w: v.width, h: UI_KIT.bodyFont * 3 }, UI_KIT.bodyFont, true);
    };

    ROSTER_CHIP_IDS.forEach((chip) => {
        const handle = mountUiButton(row, buttonView(chip, {
            selected: 'all', counts: { all: 0, sortie: 0, academyOrMission: 0, arrearsOrLeaving: 0, emptyTally: 0 }, showEmpty: false, top: 0, listTop: 0, width: 0,
        }), (event) => {
            if (alive && event.type === 'press') onSelect(chip);
        });
        buttons.set(chip, handle);
    });

    return {
        update: (next) => { view = next; draw(); },
        destroy: () => {
            alive = false;
            buttons.forEach((handle) => handle.destroy());
            buttons.clear();
            row.destroy();
            empty.destroy();
        },
    };
}

/** 讀取欠薪判定用的兩份設定；缺檔或格式不對回 null（欠薪鈕不命中，不影響其他鈕） */
export async function loadRosterPayrollRules(): Promise<RosterPayrollRules | null> {
    const resource = services().resource;
    const config = parseSeasonPayrollConfig(await resource.loadJson<unknown>('data/season-payroll.provisional'));
    const params = parsePayrollStatusUiParams(await resource.loadJson<unknown>('data/payroll-status-ui.provisional'));
    return config && params ? { config, params } : null;
}
