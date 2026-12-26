// @spec-source → 新手開場規格書.md §18.3（3 段式引導）
/**
 * OnboardingCardSkin — 引導框換白瓷釉＋細金邊、扁平按鈕、手機讀得到的字級。
 * 只改框的外觀與框內排列；框在畫面上的對齊方式照版面檔。每次重畫（換步、轉向）後呼叫。
 */
import { Label, Node, UITransform, view, Widget } from 'cc';
import { MaterialPlate } from '../components/MaterialPlate';
import { onboardingCardMetrics, onboardingCardPosition, onboardingCardRows, onboardingLines } from './OnboardingCardLogic';
import { currentScreenCssScale } from './ReadableText';
import type { UITemplateBinder } from './UITemplateBinder';

const TEXT_IDS = ['tutorialStep', 'tutorialText', 'tutorialAction'];

export function dressOnboardingCard(binder: UITemplateBinder): void {
    const card = binder.getNode('tutorialCard');
    const button = binder.getNode('btnNextTutorial');
    const size = card?.getComponent(UITransform);
    const host = card?.parent?.getComponent(UITransform);
    if (!card || !button || !size) return;
    const visible = view.getVisibleSize();
    const metrics = onboardingCardMetrics(host?.width || visible.width, host?.height || visible.height, currentScreenCssScale());

    const rows: Node[] = [];
    const heights: number[] = [];
    for (const id of TEXT_IDS) {
        const node = binder.getNode(id);
        const label = node?.getComponent(Label);
        const box = node?.getComponent(UITransform);
        if (!node || !label || !box) continue;
        // 沒有字的列不佔高度
        node.active = label.string.trim() !== '';
        if (!node.active) continue;
        free(node);
        label.fontSize = metrics.font;
        label.lineHeight = metrics.lineHeight;
        label.enableWrapText = true;
        label.horizontalAlign = Label.HorizontalAlign.LEFT;
        label.overflow = Label.Overflow.RESIZE_HEIGHT;
        box.setContentSize(metrics.textWidth, metrics.lineHeight);
        label.string = onboardingLines(label.string, metrics.textWidth, metrics.font);
        label.updateRenderData(true);
        rows.push(node);
        heights.push(Math.max(metrics.lineHeight, box.height));
    }
    const buttonSize = button.getComponent(UITransform);
    free(button);
    buttonSize?.setContentSize(metrics.buttonWidth, metrics.buttonTouchHeight);
    rows.push(button);
    heights.push(metrics.buttonTouchHeight);
    const caption = binder.getNode('btnNextTutorialLabel');
    const captionLabel = caption?.getComponent(Label);
    if (captionLabel) {
        captionLabel.fontSize = metrics.font;
        captionLabel.lineHeight = metrics.lineHeight;
    }
    caption?.getComponent(Widget)?.updateAlignment();

    const placed = onboardingCardRows(heights, metrics.pad, metrics.gap);
    size.setContentSize(metrics.width, placed.height);
    rows.forEach((node, i) => node.setPosition(0, placed.centers[i], 0));
    card.getComponent(Widget)?.updateAlignment();

    MaterialPlate.attach(card, { kind: 'panel', keep: [button.name] });
    MaterialPlate.attach(button, { kind: 'main', height: metrics.buttonArtHeight });
}

/** 紅框定位後呼叫：直拿卡片蓋住目標就移開、否則置中；橫拿貼上緣。紅框與卡片同一個父節點，座標可直接比 */
export function moveOnboardingCardClear(binder: UITemplateBinder | null): void {
    const card = binder?.getNode('tutorialCard');
    const frame = binder?.getNode('tutorialHighlight');
    const size = card?.getComponent(UITransform);
    const host = card?.parent?.getComponent(UITransform);
    const widget = card?.getComponent(Widget);
    if (!card || !size || !host || !widget) return;
    const target = frame?.active ? frame.getComponent(UITransform) : null;
    const shift = onboardingCardPosition(
        { w: host.width, h: host.height },
        { w: size.width, h: size.height },
        frame && target ? { x: frame.position.x, y: frame.position.y, w: target.width, h: target.height } : null,
    );
    widget.horizontalCenter = shift.x;
    widget.verticalCenter = shift.y;
    widget.updateAlignment();
}

/** 版面檔的對齊元件會蓋掉這裡算的位置 */
function free(node: Node): void {
    const widget = node.getComponent(Widget);
    if (widget) widget.enabled = false;
}
