/**
 * AcademyFinalAllocOverlay.ts — 期末加點畫面（PROG-2-12508，程式動態建節點，不用 prefab）
 *
 * 全螢幕半透明底＋面板：標題、剩餘點數、五列「名稱 原值→新值 －＋」、奧義卡、重來／確定。
 * 點沒分完按確定先換成提醒列（仍要確定／繼續分配）。字級一律 ≥30。
 * 按鈕同時註冊 TOUCH_START（空）與 TOUCH_END，避免點擊穿透到底下畫面。
 * open() 回傳玩家確定時的分配；節點關閉即銷毀。
 */
import { Color, Label, Node, UITransform } from 'cc';
import { fitLabel, hexToColor, makeBox, makeLabel, newUiNode, placeBox } from '../life/cocos/LifeUiKit';
import type { AcademyFinalAllocState, AcademyOugiResult } from '../../core/systems/nurture/AcademyFinalAllocation';
import type { AcademyStats } from '../../core/systems/nurture/AcademyTypes';
import { AcademyFinalAllocFlow, fillParams } from './AcademyFinalAllocFlow';

const FONT = 32;
const FONT_TITLE = 44;
const W = 680;
const H = 1000;
const ROW_H = 84;

export interface AcademyFinalAllocOverlayInput {
    readonly stats: AcademyStats;
    readonly state: AcademyFinalAllocState;
    readonly ougi: AcademyOugiResult;
    readonly lookup: (key: string) => string;
    /** 技能 id 轉顯示名；沒給就顯示 id */
    readonly skillName?: (id: string) => string;
    /** 奧義列直接用這句（專屬奧義：送哪一招、升到幾級）；沒給照原本文字 */
    readonly ougiLine?: string;
}

function tap(n: Node, onTap: () => void): void {
    n.on(Node.EventType.TOUCH_START, () => undefined);
    n.on(Node.EventType.TOUCH_END, onTap);
}

export function openAcademyFinalAllocOverlay(parent: Node, input: AcademyFinalAllocOverlayInput): Promise<AcademyFinalAllocState> {
    return new Promise((resolve) => {
        const flow = new AcademyFinalAllocFlow(input.stats, input.state, input.ougi);
        const t = (key: string, params: Record<string, string | number> = {}): string => fillParams(input.lookup(key) || key, params);
        const size = parent.getComponent(UITransform)?.contentSize;
        const sw = size?.width ?? 750;
        const sh = size?.height ?? 1334;

        const root = newUiNode('AcademyFinalAllocOverlay', parent);
        const rootUi = root.getComponent(UITransform)!;
        rootUi.setAnchorPoint(0.5, 0.5);
        rootUi.setContentSize(sw, sh);
        root.setPosition(0, 0, 0);
        const mask = makeBox(root, 'Mask', new Color(0, 0, 0, 170));
        placeBox(mask, -sw / 2, -sh / 2, sw, sh);
        tap(mask, () => undefined);

        const panel = makeBox(root, 'Panel', hexToColor('#2b2118', 245));
        placeBox(panel, -W / 2, -H / 2, W, H);
        tap(panel, () => undefined);

        const text = (name: string, x: number, y: number, w: number, h: number, fs = FONT, align: 'center' | 'left' | 'right' = 'center'): Label => {
            const box = newUiNode(name, panel);
            placeBox(box, x, y, w, h);
            const lb = makeLabel(box, `${name}Label`, fs, hexToColor('#f5e6c8'), align);
            fitLabel(lb, w, h, 8);
            return lb;
        };
        const button = (name: string, x: number, y: number, w: number, h: number, color: string, onTap: () => void): Label => {
            const b = makeBox(panel, name, hexToColor(color));
            placeBox(b, x, y, w, h);
            const lb = makeLabel(b, `${name}Label`, FONT, hexToColor('#ffffff'));
            fitLabel(lb, w, h, 6);
            tap(b, onTap);
            return lb;
        };

        const title = text('Title', 0, H - 90, W, 70, FONT_TITLE);
        const remaining = text('Remaining', 0, H - 160, W, 56);
        const rowLabels: { name: Label; value: Label; minus: Node; plus: Node }[] = [];
        const view0 = flow.view();
        view0.rows.forEach((row, i) => {
            const y = H - 260 - i * (ROW_H + 12);
            const name = text(`Stat_${row.key}`, 30, y, 140, ROW_H, FONT, 'left');
            const value = text(`Value_${row.key}`, 170, y, 260, ROW_H);
            button(`Minus_${row.key}`, 450, y, 90, ROW_H, '#6b4a2e', () => { flow.add(row.key, -1); refresh(); }).string = '－';
            button(`Plus_${row.key}`, 556, y, 90, ROW_H, '#8a5a2b', () => { flow.add(row.key, 1); refresh(); }).string = '＋';
            rowLabels.push({ name, value, minus: panel.getChildByName(`Minus_${row.key}`)!, plus: panel.getChildByName(`Plus_${row.key}`)! });
        });
        const ougiTitle = text('OugiTitle', 0, 300, W, 50);
        const ougiText = text('OugiText', 0, 240, W, 56);
        const warnText = text('WarnText', 0, 150, W, 70);

        const resetBtn = button('BtnReset', 40, 40, 280, 90, '#5a4636', () => {
            if (flow.warning) flow.cancelWarning(); else flow.reset();
            refresh();
        });
        const confirmBtn = button('BtnConfirm', W - 320, 40, 280, 90, '#a0522d', () => {
            if (flow.confirm() === 'done') {
                root.destroy();
                resolve(flow.state);
                return;
            }
            refresh();
        });

        const refresh = (): void => {
            const v = flow.view();
            title.string = t(v.titleKey);
            remaining.string = t(v.remainingKey, v.remainingParams);
            v.rows.forEach((row, i) => {
                const r = rowLabels[i];
                r.name.string = t(row.labelKey);
                r.value.string = row.added > 0 ? `${row.before} → ${row.after}` : `${row.before}`;
                r.minus.active = row.canRemove;
                r.plus.active = row.canAdd;
            });
            ougiTitle.string = t(v.ougiTitleKey);
            const sid = v.ougiParams.skillId;
            ougiText.string = input.ougiLine || t(v.ougiTextKey, { skillId: sid ? (input.skillName?.(sid) ?? sid) : '' });
            warnText.node.parent!.active = flow.warning;
            warnText.string = flow.warning ? t('ui.academy.finalalloc.warn_unspent', { remaining: v.remainingParams.remaining }) : '';
            resetBtn.string = flow.warning ? t('ui.academy.finalalloc.warn_no') : t(v.resetKey);
            confirmBtn.string = flow.warning ? t('ui.academy.finalalloc.warn_yes') : t(v.confirmKey);
        };
        refresh();
    });
}
