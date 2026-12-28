/**
 * AcademyReplacementNoticeMount — 學府先生告示宿主的程式建立（Cocos 端，不用預製體）。
 *
 * 場景下已有同名節點（AcademyReplacementNoticeHost）就沿用；沒有就在 parent 底下程式建：
 * 黑底遮罩（吃點擊）→ 宣紙面板 → 標題、一句話 → 最多 3 張人選卡（Card0..2）→ 下方兩鈕 → 右上關閉鈕。
 * 子節點名與 AcademyReplacementNoticeView 的約定一致。建立失敗會拋錯，由 AcademyReplacementNoticeHost 處理（不跳、不佔名額）。
 */
import { BlockInputEvents, Color, Graphics, HorizontalTextAlignment, Label, Node, UITransform, VerticalTextAlignment, view as ccView } from 'cc';
import { AcademyReplacementNoticeView, type NoticeTranslate } from './AcademyReplacementNoticeView';
import { ACADEMY_REPLACEMENT_NOTICE_HOST_NAME, type AcademyNoticeSurface } from './AcademyReplacementNoticeHost';

const CARD_SLOTS = 3;
const PAPER = new Color(244, 234, 206, 255);
const INK = new Color(60, 44, 28, 255);
const BUTTON_BG = new Color(120, 74, 40, 255);
const SHADE = new Color(0, 0, 0, 160);

/** 建（或沿用）告示宿主，回傳給 AcademyReplacementNoticeHost 用的顯示面 */
export function mountAcademyReplacementNoticeSurface(parent: Node, translate: NoticeTranslate): AcademyNoticeSurface {
    const existing = parent.getChildByName(ACADEMY_REPLACEMENT_NOTICE_HOST_NAME)?.getComponent(AcademyReplacementNoticeView) ?? null;
    const notice = existing ?? buildHost(parent, translate);
    notice.setTranslator(translate);
    return {
        render: (view, press) => notice.render(view, press),
        hide: () => notice.hide(),
        isActive: () => notice.node.active,
    };
}

function buildHost(parent: Node, translate: NoticeTranslate): AcademyReplacementNoticeView {
    const size = ccView.getVisibleSize();
    const root = child(parent, ACADEMY_REPLACEMENT_NOTICE_HOST_NAME, 0, 0, size.width, size.height);
    root.addComponent(BlockInputEvents);
    fill(root, SHADE, size.width, size.height);
    root.active = false;

    const panelW = Math.min(size.width * 0.9, 720);
    const panelH = Math.min(size.height * 0.8, 680);
    const panel = child(root, 'Panel', 0, 0, panelW, panelH);
    fill(panel, PAPER, panelW, panelH);

    const notice = root.addComponent(AcademyReplacementNoticeView);
    notice.titleLabel = label(panel, 'Title', 0, panelH / 2 - 60, panelW - 120, 56, 34, INK);
    notice.hintLabel = label(panel, 'Hint', 0, panelH / 2 - 130, panelW - 120, 60, 24, INK);

    const cardW = (panelW - 60) / CARD_SLOTS;
    const cardH = 300;
    for (let i = 0; i < CARD_SLOTS; i++) {
        const card = child(panel, `Card${i}`, -panelW / 2 + 30 + cardW / 2 + i * cardW, 40, cardW - 16, cardH);
        fill(card, new Color(255, 250, 235, 255), cardW - 16, cardH);
        label(card, 'Caption', 0, cardH / 2 - 30, cardW - 30, 28, 18, INK);
        label(card, 'Age', 0, cardH / 2 - 80, cardW - 30, 34, 22, INK);
        label(card, 'Specialty', 0, 0, cardW - 30, 90, 22, INK);
        const pick = child(card, 'PickButton', 0, -cardH / 2 + 40, cardW - 60, 56);
        fill(pick, BUTTON_BG, cardW - 60, 56);
        label(pick, 'Label', 0, 0, cardW - 70, 40, 22, new Color(255, 255, 255, 255)).string = translate('ui.academy.notice.pick', '請這位來');
    }

    notice.substituteButton = button(panel, 'SubstituteButton', -panelW / 4, -panelH / 2 + 60, panelW / 2 - 40, 64);
    notice.deferButton = button(panel, 'DeferButton', panelW / 4, -panelH / 2 + 60, panelW / 2 - 40, 64);
    notice.closeButton = button(panel, 'CloseButton', panelW / 2 - 40, panelH / 2 - 40, 56, 56);
    return notice;
}

function child(parent: Node, name: string, x: number, y: number, w: number, h: number): Node {
    const node = new Node(name);
    node.layer = parent.layer;
    parent.addChild(node);
    node.setPosition(x, y, 0);
    node.addComponent(UITransform).setContentSize(w, h);
    return node;
}

function fill(node: Node, color: Color, w: number, h: number): void {
    const g = node.addComponent(Graphics);
    g.fillColor = color;
    g.rect(-w / 2, -h / 2, w, h);
    g.fill();
}

function label(parent: Node, name: string, x: number, y: number, w: number, h: number, fontSize: number, color: Color): Label {
    const node = child(parent, name, x, y, w, h);
    const l = node.addComponent(Label);
    l.fontSize = fontSize;
    l.lineHeight = Math.round(fontSize * 1.3);
    l.color = color;
    l.horizontalAlign = HorizontalTextAlignment.CENTER;
    l.verticalAlign = VerticalTextAlignment.CENTER;
    l.enableWrapText = true;
    l.string = '';
    return l;
}

function button(parent: Node, name: string, x: number, y: number, w: number, h: number): Node {
    const node = child(parent, name, x, y, w, h);
    fill(node, BUTTON_BG, w, h);
    label(node, 'Label', 0, 0, w - 16, h - 8, 24, new Color(255, 255, 255, 255));
    return node;
}
