// @spec-source → docs/academy-instructor-card-spec.md §7；PROG-2-12643
/**
 * InstructorGachaWidgets（依賴 cc）— 教官池新抽卡路徑的畫面元件：確認／餘額不足視窗、天井進度條。
 * 判斷與文字在 core/gacha/InstructorGachaScreen.ts；這裡只管節點。畫面以數字與進度條為主，長說明收進「機率」鈕。
 */
import { Button, Color, Label, Node, UITransform } from 'cc';
import { showConfirmModal } from '../components/ConfirmModal';
import { SolidBackground } from '../components/SolidBackground';
import { peekOrientation } from './OrientationManager';
import { findFreeSlot, type Rect } from '../../core/gacha/InstructorRatePage';
import {
    screenText, type InstructorConfirmView, type InstructorGachaUi, type InstructorShortView, type ScreenTextOf,
} from '../../core/gacha/InstructorGachaScreen';

export function createInstructorGachaUi(getParent: () => Node | null, textOf: ScreenTextOf): InstructorGachaUi {
    const t = (key: string, ...args: string[]): string => screenText(textOf, key, ...args);
    return {
        confirm: (view: InstructorConfirmView) => new Promise<boolean>((resolve) => {
            const parent = getParent();
            if (!parent?.isValid) { resolve(false); return; }
            const b = view.breakdown;
            const lines: string[] = [];
            if (view.changed) lines.push(t('instructor.gacha.confirm.changed'));
            if (b.ticketsUsed > 0) lines.push(t('instructor.gacha.confirm.ticket', String(b.ticketsUsed)));
            if (b.jadeUsed > 0) lines.push(t('instructor.gacha.confirm.jade', String(b.jadeUsed)));
            lines.push(t('instructor.gacha.test.banner'));
            showConfirmModal(parent, {
                key: 'instructor-gacha-confirm',
                title: t('instructor.gacha.confirm.title'),
                body: lines.join('\n'),
                buttons: [
                    { label: t('instructor.gacha.confirm.cancel'), onClick: () => resolve(false) },
                    { label: t('instructor.gacha.confirm.ok'), primary: true, onClick: () => resolve(true) },
                ],
            });
        }),
        insufficient: (view: InstructorShortView) => new Promise<void>((resolve) => {
            const parent = getParent();
            if (!parent?.isValid) { resolve(); return; }
            showConfirmModal(parent, {
                key: 'instructor-gacha-short',
                title: t('instructor.gacha.short.title'),
                body: t('instructor.gacha.short.by', String(view.shortBy)),
                buttons: [{ label: t('instructor.gacha.short.close'), primary: true, onClick: () => resolve() }],
            });
        }),
    };
}

export const INSTRUCTOR_PITY_STRIP_NODE = 'InstructorPityStrip';
const BAR_NODE = 'PityBar';

/**
 * 天井進度條：「再 N 抽必出 SSR」＋進度條。旗標關或不是教官池時藏起來；
 * 在畫面上量出文字與按鈕外框，找一塊不重疊的空位，找不到就不顯示（寧可沒有也不重疊）。
 */
export function syncInstructorPityStrip(host: Node | null, show: boolean, text: string, ratio: number): void {
    if (!host?.isValid) return;
    let node = host.getChildByName(INSTRUCTOR_PITY_STRIP_NODE);
    if (!show) { if (node) node.active = false; return; }
    const hostUi = host.getComponent(UITransform);
    if (!hostUi) return;
    const portrait = peekOrientation() === 'portrait';
    const size = portrait ? { w: 560, h: 170, font: 36 } : { w: 320, h: 76, font: 18 };
    if (node) node.active = false;
    const hostBox = hostUi.getBoundingBoxToWorld();
    const bounds = { x: hostBox.x, y: hostBox.y, w: hostBox.width, h: hostBox.height };
    const avoid: Rect[] = [];
    const walk = (n: Node): void => {
        if (!n.activeInHierarchy || n.name === INSTRUCTOR_PITY_STRIP_NODE) return;
        const ui = n.getComponent(UITransform);
        if (ui && (n.getComponent(Label) || n.getComponent(Button))) {
            const b = ui.getBoundingBoxToWorld();
            if (b.width < bounds.w * 0.8 && b.height < bounds.h * 0.5) avoid.push({ x: b.x, y: b.y, w: b.width, h: b.height });
        }
        n.children.forEach(walk);
    };
    walk(host);
    const slot = findFreeSlot(bounds, avoid, size, { x: bounds.x + bounds.w * 0.5, y: bounds.y + bounds.h * 0.12 });
    if (!slot) return;
    if (!node) {
        node = new Node(INSTRUCTOR_PITY_STRIP_NODE);
        node.layer = host.layer;
        node.parent = host;
        node.addComponent(UITransform);
        node.addComponent(SolidBackground).color = new Color(10, 14, 22, 190);
        const label = node.addComponent(Label);
        label.enableWrapText = false;
        label.color = new Color(245, 210, 122, 255);
        label.horizontalAlign = Label.HorizontalAlign.CENTER;
        label.verticalAlign = Label.VerticalAlign.CENTER;
        label.overflow = Label.Overflow.SHRINK;
        label.cacheMode = Label.CacheMode.NONE;
        const bar = new Node(BAR_NODE);
        bar.layer = host.layer;
        bar.parent = node;
        bar.addComponent(UITransform);
        bar.addComponent(SolidBackground).color = new Color(245, 210, 122, 255);
    }
    node.getComponent(UITransform)?.setContentSize(size.w, size.h);
    const label = node.getComponent(Label);
    if (label) { label.string = text; label.fontSize = size.font; label.lineHeight = Math.round(size.font * 1.25); }
    const barH = Math.max(8, Math.round(size.h * 0.14));
    const bar = node.getChildByName(BAR_NODE);
    if (bar) {
        const w = Math.max(2, Math.round((size.w - 16) * Math.min(1, Math.max(0, ratio))));
        bar.getComponent(UITransform)?.setContentSize(w, barH);
        bar.setPosition(-(size.w - 16) / 2 + w / 2, -size.h / 2 + barH / 2 + 6, 0);
    }
    node.setWorldPosition(slot.x + slot.w / 2, slot.y + slot.h / 2, node.worldPosition.z);
    node.active = true;
    node.setSiblingIndex(host.children.length - 1);
}
