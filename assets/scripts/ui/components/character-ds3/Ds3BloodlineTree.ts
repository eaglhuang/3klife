// @spec-source → 血統樹14人UI規格書；character_v3 命分頁左區（bloodline-fullscreen）；UI-2-0168
/**
 * Ds3BloodlineTree — 人物頁命分頁的左區血統樹。
 *
 * 轉換器只抓預設分頁，命分頁才出現的左區不會進版面檔，所以在 host 上用程式建出節點；
 * 祖先資料、點擊與連線都交給既有的 BloodlineTreePanel，這裡只負責版型。
 *
 * Unity 對照：像一支 runtime 組 UI 的 Builder，節點命名照 BloodlineTreePanel 要求的 Prefab 結構。
 */
import { BlockInputEvents, Color, Graphics, Label, Node, UITransform, Mask, Sprite } from 'cc';
import { treeCardNodeName } from '../../../core/systems/BloodlineTreeBinding';
import { PEDIGREE_SEAT_WEIGHTS, pedigreeRowLabel, TREE_CARD_AVATAR, TREE_CARD_KIN_FRAME } from '../../../core/systems/BloodlineTreeSlots';
import { type MilestoneStage } from '../../../core/systems/FamilyMilestone';
import { bloodlineTreeRowVisible } from '../../../core/systems/BloodlineTreeViewMode';
import { BloodlineTreePanel } from '../../panels/BloodlineTreePanel';
import { DS3_DESIGN_HEIGHT, DS3_DESIGN_WIDTH, ds3BloodlineRegion, ds3ContentScale, type Ds3BloodlineRegion } from './Ds3BloodlineTreeGeometry';
import type { PopupSpeakerPlacement } from '../../core/PopupGeneralSpeaker';
import { BLOODLINE_VIEW_TOGGLE_NODE, ensureBloodlineViewToggle, refreshBloodlineViewToggle } from '../BloodlineTreeViewToggle';
import { paintLineageTreePage, type LineageTextTranslator } from '../lineage/LineageTreePageView';
import type { LineageTreePageViewModel } from '../../../core/systems/LineageTreePageModel';

export const DS3_BLOODLINE_TREE_NODE_NAME = 'Ds3BloodlineTree';

/** 左區預設＝設計解析度下扣掉右欄的整塊；實際大小每次開啟依主體重算。其餘座標相對左區中心 */
const REGION = ds3BloodlineRegion(DS3_DESIGN_WIDTH, DS3_DESIGN_HEIGHT);
const LABEL_COLUMN_X = -405;
const CARDS_CENTER_X = 115;
const TITLE = { text: '家族血統樹', y: 480, width: 920, height: 40, fontSize: 26, color: '#FFE088' };
/** 簡化／專家切換鈕：標題列右端，曾祖父母列上方（血統理論 §E-6，PROG-2-1897；共用元件 PROG-2-1899） */
const TOGGLE_POS = { x: 500, y: 480 };

/** 本代武將的頭像與一句台詞：左區右下角，位置用左區尺寸的比例（避開本代卡與圖例） */
export const BLOODLINE_SPEAKER_SLOT = 'subject';
export const BLOODLINE_SPEAKER_PLACEMENT: PopupSpeakerPlacement = {
    avatarX: 0.92, avatarY: 0.17, avatarSize: 0.13,
    bubble: { x: 0.74, y: 0.17, width: 0.27, height: 0.1 },
};

const ROWS = [
    { row: 1, container: 'Gen1Container', count: 8, step: 115, y: 380, width: 108, height: 96, zh: '曾祖父母', weight: PEDIGREE_SEAT_WEIGHTS.greatGrandparent, color: '#8C8575' },
    { row: 2, container: 'Gen2Container', count: 4, step: 230, y: 210, width: 170, height: 96, zh: '祖父母', weight: PEDIGREE_SEAT_WEIGHTS.grandparent, color: '#B0A880' },
    { row: 3, container: 'Gen3Container', count: 2, step: 460, y: 40, width: 210, height: 96, zh: '父母', weight: PEDIGREE_SEAT_WEIGHTS.parent, color: '#C8B87A' },
] as const;
const SUBJECT = { y: -150, width: 240, height: 120, sub: '(1人)', zh: '本代', color: '#FFE088' };
const LEGEND = {
    y: -490,
    step: 150,
    items: [
        { text: '藍·武力', color: '#6FA8FF' },
        { text: '粉·傳授', color: '#FF9BBA' },
        { text: '綠·戰法', color: '#86E1A5' },
        { text: '紫·運氣', color: '#C494FF' },
        { text: '白·靈獸', color: '#D0D0D0' },
        { text: '紅·體魄', color: '#FF8D6E' },
    ],
};

const BACKGROUND = new Color(20, 18, 16, 255);
const CARD_FILL = new Color(38, 32, 24, 255);
const CARD_BORDER = new Color(77, 70, 53, 255);
const SUBJECT_BORDER = new Color(255, 224, 136, 255);
const CARD_TEXT = new Color(232, 228, 220, 255);
const CARD_FONT_SIZE = 14;
const CARD_RADIUS = 10;

function addNode(parent: Node, name: string, x: number, y: number, width: number, height: number): Node {
    const node = new Node(name);
    node.layer = parent.layer;
    node.parent = parent;
    node.setPosition(x, y, 0);
    node.addComponent(UITransform).setContentSize(width, height);
    return node;
}

function addLabel(parent: Node, name: string, text: string, x: number, y: number, width: number, height: number, fontSize: number, color: Color): Label {
    const label = addNode(parent, name, x, y, width, height).addComponent(Label);
    label.overflow = Label.Overflow.CLAMP;
    label.enableWrapText = true;
    label.horizontalAlign = Label.HorizontalAlign.CENTER;
    label.verticalAlign = Label.VerticalAlign.CENTER;
    label.fontSize = fontSize;
    label.lineHeight = Math.round(fontSize * 1.3);
    label.color = color;
    label.string = text;
    return label;
}

const KIN_FRAME_FILL = new Color(0, 0, 0, 0);
const KIN_FRAME_BORDER = new Color().fromHEX('#E5483A');
const KIN_FRAME_LINE_WIDTH = 4;

function fillRoundRect(node: Node, width: number, height: number, fill: Color, border: Color, lineWidth = 2): void {
    const graphics = node.addComponent(Graphics);
    graphics.fillColor = fill;
    graphics.strokeColor = border;
    graphics.lineWidth = lineWidth;
    graphics.roundRect(-width / 2, -height / 2, width, height, CARD_RADIUS);
    graphics.fill();
    graphics.stroke();
}

/** 圓形頭像：外層遮罩、內層 Sprite；有頭像時才由 BloodlineTreePanel 打開 */
function addCardAvatar(card: Node): void {
    const { nodeName, size, y } = TREE_CARD_AVATAR;
    const holder = addNode(card, nodeName, 0, y, size, size);
    holder.addComponent(Mask).type = Mask.Type.GRAPHICS_ELLIPSE;
    const sprite = addNode(holder, 'Sprite', 0, 0, size, size).addComponent(Sprite);
    sprite.sizeMode = Sprite.SizeMode.CUSTOM;
    holder.active = false;
}

function buildGenerationRow(root: Node, config: (typeof ROWS)[number]): void {
    addLabel(root, `GenLabel_${config.row}`, pedigreeRowLabel(config.zh, config.count, config.weight), LABEL_COLUMN_X, config.y, 90, 60, 15, new Color().fromHEX(config.color));
    const container = addNode(root, config.container, CARDS_CENTER_X, config.y, config.step * config.count, config.height);
    for (let i = 0; i < config.count; i++) {
        const x = (i - (config.count - 1) / 2) * config.step;
        const card = addNode(container, treeCardNodeName(config.row, i), x, 0, config.width, config.height);
        fillRoundRect(card, config.width, config.height, CARD_FILL, CARD_BORDER);
        addLabel(card, 'Txt', '—', 0, 0, config.width - 8, config.height - 8, CARD_FONT_SIZE, CARD_TEXT);
        addCardAvatar(card);
        const kinFrame = addNode(card, TREE_CARD_KIN_FRAME, 0, 0, config.width, config.height);
        fillRoundRect(kinFrame, config.width, config.height, KIN_FRAME_FILL, KIN_FRAME_BORDER, KIN_FRAME_LINE_WIDTH);
        kinFrame.active = false;
    }
}

/** 世代標題跟著卡片列顯示 */
function refreshGenLabels(root: Node, panel: BloodlineTreePanel): void {
    ROWS.forEach((config) => {
        const label = root.getChildByName(`GenLabel_${config.row}`);
        if (label) label.active = bloodlineTreeRowVisible((4 - config.row) as 1 | 2 | 3, panel.viewMode, panel.milestoneStage);
    });
}

function buildTree(host: Node): Node {
    const root = addNode(host, DS3_BLOODLINE_TREE_NODE_NAME, REGION.x, 0, REGION.width, REGION.height);
    root.addComponent(BlockInputEvents);
    root.addComponent(Graphics);

    addLabel(root, 'TreeTitle', TITLE.text, CARDS_CENTER_X, TITLE.y, TITLE.width, TITLE.height, TITLE.fontSize, new Color().fromHEX(TITLE.color)).overflow = Label.Overflow.SHRINK;
    addNode(root, 'LineGraphics', 0, 0, REGION.width, REGION.height);
    ROWS.forEach((config) => buildGenerationRow(root, config));

    addLabel(root, 'GenLabel_Subject', `${SUBJECT.zh}\n${SUBJECT.sub}`, LABEL_COLUMN_X, SUBJECT.y, 90, 60, 15, new Color().fromHEX(SUBJECT.color));
    const subject = addNode(root, 'TargetPortrait', CARDS_CENTER_X, SUBJECT.y, SUBJECT.width, SUBJECT.height);
    fillRoundRect(subject, SUBJECT.width, SUBJECT.height, CARD_FILL, SUBJECT_BORDER);
    addLabel(subject, 'Txt', '', 0, 0, SUBJECT.width - 12, SUBJECT.height - 12, 28, new Color().fromHEX(SUBJECT.color));

    LEGEND.items.forEach((item, i) => {
        const x = CARDS_CENTER_X + (i - (LEGEND.items.length - 1) / 2) * LEGEND.step;
        addLabel(root, `Legend_${i}`, `● ${item.text}`, x, LEGEND.y, LEGEND.step, 24, 14, new Color().fromHEX(item.color));
    });

    const panel = root.addComponent(BloodlineTreePanel);
    panel.gen1Container = root.getChildByName('Gen1Container');
    panel.gen2Container = root.getChildByName('Gen2Container');
    panel.gen3Container = root.getChildByName('Gen3Container');
    ensureBloodlineViewToggle(root, panel, TOGGLE_POS.x, TOGGLE_POS.y, () => refreshGenLabels(root, panel));
    root.children.forEach((child) => BASE_POSITION.set(child, { x: child.position.x, y: child.position.y }));
    return root;
}

/** 建樹時記下每個子節點的設計位置，縮放時從這裡重算（每次開啟都可重複套用，不會越縮越小） */
const BASE_POSITION = new WeakMap<Node, { x: number; y: number }>();

/** 依主體尺寸把左區撐滿（左到右欄、上到下），並重畫底板；區域窄時樹內容等比縮小，寬時維持置中 */
function fitRegion(root: Node, region: Ds3BloodlineRegion): void {
    root.setPosition(region.x, 0, root.position.z);
    root.getComponent(UITransform)?.setContentSize(region.width, region.height);
    root.getChildByName('LineGraphics')?.getComponent(UITransform)?.setContentSize(region.width, region.height);
    const scale = ds3ContentScale(region);
    root.children.forEach((child) => {
        const base = BASE_POSITION.get(child);
        if (!base) return;
        child.setPosition(base.x * scale, base.y * scale, child.position.z);
        child.setScale(scale, scale, 1);
    });
    const background = root.getComponent(Graphics);
    if (!background) return;
    background.clear();
    background.fillColor = BACKGROUND;
    background.rect(-region.width / 2, -region.height / 2, region.width, region.height);
    background.fill();
}

/** 取得（或建立）血統樹面板，並填入本代姓名與家族門第 */
export function ensureDs3BloodlineTree(host: Node, subjectName: string, clanTierName: string, stage: MilestoneStage = 4): BloodlineTreePanel {
    const root = host.getChildByName(DS3_BLOODLINE_TREE_NODE_NAME) ?? buildTree(host);
    const hostTransform = host.getComponent(UITransform);
    fitRegion(root, ds3BloodlineRegion(hostTransform?.width ?? DS3_DESIGN_WIDTH, hostTransform?.height ?? DS3_DESIGN_HEIGHT));
    const subjectLabel = root.getChildByName('TargetPortrait')?.getChildByName('Txt')?.getComponent(Label);
    if (subjectLabel) subjectLabel.string = subjectName;
    const titleLabel = root.getChildByName('TreeTitle')?.getComponent(Label);
    if (titleLabel) titleLabel.string = `${TITLE.text}｜門第：${clanTierName}`;
    const panel = root.getComponent(BloodlineTreePanel) as BloodlineTreePanel;
    panel.setMilestoneStage(stage);
    refreshGenLabels(root, panel);
    const toggle = root.getChildByName(BLOODLINE_VIEW_TOGGLE_NODE);
    if (toggle) refreshBloodlineViewToggle(toggle, panel);
    return panel;
}

/** 命分頁舊 14 人樹的節點：代數容器、代數標題、連線、主體頭像、圖例、簡化／專家切換鈕 */
const OLD_TREE_NODE_NAMES: readonly string[] = [
    'Gen1Container', 'Gen2Container', 'Gen3Container',
    'GenLabel_1', 'GenLabel_2', 'GenLabel_3', 'GenLabel_Subject',
    'TargetPortrait', 'LineGraphics', BLOODLINE_VIEW_TOGGLE_NODE,
    ...LEGEND.items.map((_, i) => `Legend_${i}`),
];

/**
 * 命分頁（DS3 預設版面）改畫傳承 7 格（PROG-2-10688）：隱藏舊 14 人樹的卡片列與圖例，7 格畫在左區。
 * 每次刷新都要在 ensureDs3BloodlineTree 之後呼叫（該函式會重新打開代數標題）。
 * 面板的代數容器參照一併清掉，BloodlineTreePanel 之後就不會再把舊卡打開。
 */
export function showDs3LineageTreePage(panel: BloodlineTreePanel, vm: LineageTreePageViewModel, translate: LineageTextTranslator): Node {
    const root = panel.node;
    panel.gen1Container = null;
    panel.gen2Container = null;
    panel.gen3Container = null;
    for (const name of OLD_TREE_NODE_NAMES) {
        const node = root.getChildByName(name);
        if (node) node.active = false;
    }
    return paintLineageTreePage(root, vm, translate);
}
