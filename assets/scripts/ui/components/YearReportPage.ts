// @spec-source → 見 docs/cross-reference-index.md
/** YearReportPage — 「第 N 年總結」白瓷釉整頁（View）。在宿主節點上重畫；轉向時跟著重排。 */
import { Color, director, Director, Graphics, Label, Mask, Node, ScrollView, sys, tween, UITransform, Vec3 } from 'cc';
import { services } from '../../core/managers/ServiceLoader';
import { computeSafeInsets } from '../../shared/cutin/cutinSupport';
import { DeferredRebuild } from '../core/DeferredRebuild';
import { currentScreenCssScale } from '../core/ReadableText';
import type { YearReportPageModel } from '../core/YearReportController';
import { YEAR_REPORT_CSS as CSS, yearReportLayout, type YearReportBox } from '../core/YearReportLayout';
import { AvatarFrame, type AvatarFrameView } from './AvatarFrame';
import { MaterialPlate } from './MaterialPlate';

const ROOT = 'YearReportPage';
const INK = '#17445A';
const UP = '#1F6B45';
const DOWN = '#8E2436';
const BACKDROP = '#F4F8F8';

export interface YearReportPagePerson { rarityTier?: string | null; gender?: string | null }

/** 年報列的頭像框內容：不畫頭像下方的小名字（句子裡已有名字），其餘沿用人物資料 */
export function yearReportAvatarView(generalId: string, person: YearReportPagePerson | undefined): AvatarFrameView {
    return { generalId, ...person, name: null };
}

function child(parent: Node, name: string, box: YearReportBox): Node {
    const node = new Node(name);
    node.layer = parent.layer;
    node.addComponent(UITransform).setContentSize(box.w, box.h);
    node.setPosition(box.x, box.y, 0);
    parent.addChild(node);
    return node;
}

function text(parent: Node, name: string, value: string, box: YearReportBox, size: number, color: string, align: number): Node {
    const node = child(parent, name, box);
    const label = node.addComponent(Label);
    label.font = services().i18n.getFont('body') ?? label.font;
    label.fontSize = Math.ceil(size);
    label.lineHeight = Math.ceil(size * 1.3);
    label.horizontalAlign = align;
    label.verticalAlign = Label.VerticalAlign.CENTER;
    label.enableWrapText = true;
    label.overflow = Label.Overflow.SHRINK;
    label.color = new Color().fromHEX(color);
    label.isBold = true;
    label.string = value;
    return node;
}

/** 沒有人物的項目：同色系圖示佔頭像位 */
function icon(parent: Node, kind: 'people' | 'shield', x: number, size: number): void {
    const g = child(parent, 'Icon', { x, y: 0, w: size, h: size }).addComponent(Graphics);
    const r = size / 2;
    g.fillColor = new Color().fromHEX('#DCE9EC');
    g.circle(0, 0, r);
    g.fill();
    g.fillColor = new Color().fromHEX(INK);
    if (kind === 'shield') {
        g.moveTo(-r * 0.45, r * 0.45);
        g.lineTo(r * 0.45, r * 0.45);
        g.lineTo(r * 0.45, -r * 0.05);
        g.lineTo(0, -r * 0.55);
        g.lineTo(-r * 0.45, -r * 0.05);
        g.close();
    } else {
        g.circle(0, r * 0.22, r * 0.24);
        g.ellipse(0, -r * 0.34, r * 0.46, r * 0.26);
    }
    g.fill();
}

/** 每個宿主目前這次畫面的重建排隊與尺寸監聽 */
const _live = new WeakMap<Node, { rebuild: DeferredRebuild; onSize: () => void }>();

export function renderYearReportPage(
    host: Node, model: YearReportPageModel, onConfirm: () => void,
    personOf: (generalId: string) => YearReportPagePerson | undefined,
): void {
    const prev = _live.get(host);
    if (prev) { prev.rebuild.cancel(); host.off(Node.EventType.SIZE_CHANGED, prev.onSize); }
    const draw = (): void => {
        if (!host.isValid) return;
        const old = host.getChildByName(ROOT);
        if (old) { old.removeFromParent(); old.destroy(); }
        const size = host.getComponent(UITransform)!;
        const width = size.width;
        const height = size.height;
        const px = 1 / Math.max(0.01, currentScreenCssScale());
        const insets = computeSafeInsets({ width, height }, sys.getSafeAreaRect?.() ?? null);
        const layout = yearReportLayout(width, height, insets, px, model.rows.length);
        const root = child(host, ROOT, { x: 0, y: 0, w: width, h: height });
        const bg = root.addComponent(Graphics);
        bg.fillColor = new Color().fromHEX(BACKDROP);
        bg.rect(-width / 2, -height / 2, width, height);
        bg.fill();
        text(root, 'Title', model.title, layout.title, CSS.titleFont * px, INK, Label.HorizontalAlign.CENTER);

        const { list, columns, rowHeight } = layout;
        if (model.rows.length === 0) {
            text(root, 'Calm', model.calmText, list, CSS.bodyFont * px, INK, Label.HorizontalAlign.CENTER);
        } else {
            const scrollNode = child(root, 'List', list);
            const view = child(scrollNode, 'view', { x: 0, y: 0, w: list.w, h: list.h });
            view.addComponent(Mask);
            const contentH = Math.max(list.h, layout.contentHeight);
            const content = child(view, 'content', { x: 0, y: 0, w: list.w, h: contentH });
            content.getComponent(UITransform)!.setAnchorPoint(0.5, 1);
            content.setPosition(0, list.h / 2, 0);
            const scroll = scrollNode.addComponent(ScrollView);
            scroll.horizontal = false;
            scroll.vertical = true;
            scroll.content = content;
            scroll.enabled = false;
            scroll.enabled = true;

            const cellW = list.w / columns;
            const gap = 4 * px;
            const avatar = CSS.avatar * px;
            const valueW = 56 * px;
            model.rows.forEach((row, i) => {
                const cell = child(content, `Row${i}`, {
                    x: -list.w / 2 + cellW * (i % columns + 0.5), y: -rowHeight * (Math.floor(i / columns) + 0.5),
                    w: cellW - gap * 2, h: rowHeight - gap,
                });
                MaterialPlate.attach(cell, { kind: 'info', material: 'porcelain' });
                const w = cellW - gap * 2;
                const avatarX = -w / 2 + gap * 2 + avatar / 2;
                if (row.personId) {
                    const frame = new AvatarFrame(cell, avatar);
                    frame.node.setPosition(avatarX, 0, 0);
                    frame.render(yearReportAvatarView(row.personId, personOf(row.personId)));
                } else {
                    icon(cell, row.icon ?? 'people', avatarX, avatar);
                }
                const textLeft = avatarX + avatar / 2 + gap * 3;
                const textW = w / 2 - gap * 2 - valueW - textLeft;
                text(cell, 'Reason', row.text, { x: textLeft + textW / 2, y: 0, w: textW, h: rowHeight - gap }, CSS.bodyFont * px, INK, Label.HorizontalAlign.LEFT);
                if (!row.value) return;
                const value = text(cell, 'Value', `${row.value > 0 ? '+' : '−'}${Math.abs(row.value)}`,
                    { x: w / 2 - gap * 2 - valueW / 2, y: 0, w: valueW, h: rowHeight - gap }, CSS.valueFont * px, row.value > 0 ? UP : DOWN, Label.HorizontalAlign.RIGHT);
                value.setScale(0.4, 0.4, 1);
                tween(value).delay(0.08 * Math.min(i, 8)).to(0.16, { scale: new Vec3(1.3, 1.3, 1) }).to(0.1, { scale: new Vec3(1, 1, 1) }).start();
            });
        }

        const button = child(root, 'btnCloseYearReport', layout.button);
        text(button, 'Label', model.confirmText, { x: 0, y: 0, w: layout.button.w, h: layout.button.h }, CSS.buttonFont * px, INK, Label.HorizontalAlign.CENTER);
        button.on(Node.EventType.TOUCH_END, () => { rebuild.confirm(onConfirm); });
        MaterialPlate.attach(button, { kind: 'main', material: 'porcelain' });
    };
    const rebuild = new DeferredRebuild((run) => { director.once(Director.EVENT_BEFORE_UPDATE, run); }, draw);
    const onSize = (): void => { rebuild.request(); };
    _live.set(host, { rebuild, onSize });
    host.on(Node.EventType.SIZE_CHANGED, onSize);
    draw();
}
