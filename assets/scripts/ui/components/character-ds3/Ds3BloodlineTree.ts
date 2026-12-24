// @spec-source → 家族傳承雙層規格書.md (doc_spec_1495) §12.1 人物頁「命・傳承」；character_v3 命分頁左區
/**
 * Ds3BloodlineTree — 人物頁命分頁的左區：傳承／道場兩分頁（取代舊 14 祖先樹）。
 *
 * 轉換器只抓預設分頁，命分頁才出現的左區不會進版面檔，所以在 host 上用程式建出節點；
 * 這裡只管左區底板與位置，分頁內容在 LineagePagesView。
 * 檔名與底板節點名沿用舊名（LobbyScene 與線上試玩檢查依賴）。
 */
import { BlockInputEvents, Color, Graphics, Layout, Node, UITransform, Vec3, Widget } from 'cc';
import type { AncestorPeekView } from '../../../core/systems/AncestorTreeLayout';
import type { MilestoneStage } from '../../../core/systems/FamilyMilestone';
import type { LineageTreePageViewModel } from '../../../core/systems/LineageTreePageModel';
import type { PopupSpeakerPlacement } from '../../core/PopupGeneralSpeaker';
import { openLineageCardGacha } from '../lineage/LineageCardDrawOpener';
import { dojoVisitStoreFromSession, lineageHouseViewModelFor, paintLineagePages } from '../lineage/LineagePagesView';
import { LOCAL_FAKE_DOJO_IDS, localFakeDojoPort } from '../../../core/api/dojo/LocalFakeDojoTable';
import type { LineageTextTranslator } from '../lineage/LineageTreePageView';
import { DS3_DESIGN_HEIGHT, DS3_DESIGN_WIDTH, ds3BloodlineLayout, type Ds3BloodlineLayout } from './Ds3BloodlineTreeGeometry';

export const DS3_BLOODLINE_TREE_NODE_NAME = 'Ds3BloodlineTree';

/** 本代武將的頭像與一句台詞：左區右上角（分頁鈕右側），位置用左區尺寸的比例，不蓋住兩分頁的卡片 */
export const BLOODLINE_SPEAKER_SLOT = 'subject';
export const BLOODLINE_SPEAKER_PLACEMENT: PopupSpeakerPlacement = {
    avatarX: 0.94, avatarY: 0.955, avatarSize: 0.08,
    bubble: { x: 0.745, y: 0.955, width: 0.29, height: 0.08 },
};

const BACKGROUND = new Color(20, 18, 16, 255);

/**
 * 呼叫端（LobbyScene）持有的左區物件。
 * onCardPeek 與 loadForGeneral 是舊祖先樹留下的介面，新分頁不用；等 LobbyScene 的呼叫端清掉後一起刪。
 */
export interface Ds3LineagePanel {
    readonly node: Node;
    readonly clanName: string;
    onCardPeek: ((view: AncestorPeekView) => void) | null;
    loadForGeneral(generalId: string): Promise<void>;
}

const RIGHT_COLUMN_NODE_NAME = 'CharacterDs3Main_div_6';
const CONTENT_SLOT_NODE_NAME = 'ContentSlot';
const TAB_RAIL_NODE_NAME = 'CharacterDs3Main_div_7';

interface NodeMemo { node: Node; pos: Vec3; width: number; height: number }
interface RightColumnMemo {
    nodes: NodeMemo[];
    widgets: Array<{ widget: Widget; enabled: boolean }>;
    layouts: Array<{ layout: Layout; enabled: boolean }>;
}
/** 直拿時改過版面的右欄：記住原本的位置與尺寸，橫拿或離開命分頁時還原 */
const rightColumnMemos = new WeakMap<Node, RightColumnMemo>();

function findDescendant(root: Node, name: string): Node | null {
    for (const child of root.children) {
        if (child.name === name) return child;
        const hit = findDescendant(child, name);
        if (hit) return hit;
    }
    return null;
}

function memoOf(node: Node): NodeMemo {
    const transform = node.getComponent(UITransform);
    return { node, pos: node.position.clone(), width: transform?.width ?? 0, height: transform?.height ?? 0 };
}

function setSize(node: Node, width: number, height: number): void {
    node.getComponent(UITransform)?.setContentSize(width, height);
}

/** 直拿：右欄移到主體底部整寬，內容在上、分頁鈕橫排在底；舊版面（Widget／Layout）先記下來再關掉 */
function applyPortraitRightColumn(host: Node, layout: Ds3BloodlineLayout): void {
    const column = findDescendant(host, RIGHT_COLUMN_NODE_NAME);
    if (!column || column.parent !== host) return;
    const slot = findDescendant(column, CONTENT_SLOT_NODE_NAME);
    const rail = findDescendant(column, TAB_RAIL_NODE_NAME);
    if (!rightColumnMemos.has(column)) {
        const railButtons = rail ? rail.children.map(memoOf) : [];
        rightColumnMemos.set(column, {
            nodes: [column, slot, rail].filter((n): n is Node => !!n).map(memoOf).concat(railButtons),
            widgets: column.getComponents(Widget).map(widget => ({ widget, enabled: widget.enabled })),
            layouts: [column, rail].filter((n): n is Node => !!n).flatMap(n => n.getComponents(Layout)).map(l => ({ layout: l, enabled: l.enabled })),
        });
    }
    const memo = rightColumnMemos.get(column)!;
    for (const w of memo.widgets) w.widget.enabled = false;
    for (const l of memo.layouts) l.layout.enabled = false;
    const rc = layout.rightColumn;
    column.setPosition(rc.x, rc.y, column.position.z);
    setSize(column, rc.width, rc.height);
    if (slot) {
        slot.setPosition(0, layout.railHeight / 2, slot.position.z);
        setSize(slot, rc.width, layout.contentHeight);
    }
    if (rail) {
        rail.setPosition(0, -rc.height / 2 + layout.railHeight / 2, rail.position.z);
        setSize(rail, rc.width, layout.railHeight);
        const buttons = rail.children;
        buttons.forEach((button, i) => {
            button.setPosition(-rc.width / 2 + ((i + 0.5) * rc.width) / buttons.length, 0, button.position.z);
        });
    }
}

/** 還原右欄為橫拿版面（Widget 與 Layout 重新打開、位置尺寸放回原值）；沒改過時不動 */
export function restoreDs3RightColumn(host: Node): void {
    const column = findDescendant(host, RIGHT_COLUMN_NODE_NAME);
    const memo = column ? rightColumnMemos.get(column) : undefined;
    if (!column || !memo) return;
    for (const m of memo.nodes) {
        m.node.setPosition(m.pos);
        setSize(m.node, m.width, m.height);
    }
    for (const w of memo.widgets) w.widget.enabled = w.enabled;
    for (const l of memo.layouts) l.layout.enabled = l.enabled;
    rightColumnMemos.delete(column);
}

/** 依主體尺寸把左區撐滿並重畫底板；直拿時同時把右欄排到底部，橫拿則還原右欄 */
function fitRegion(root: Node, host: Node): Ds3BloodlineLayout {
    const hostTransform = host.getComponent(UITransform);
    const layout = ds3BloodlineLayout(hostTransform?.width ?? DS3_DESIGN_WIDTH, hostTransform?.height ?? DS3_DESIGN_HEIGHT);
    const region = layout.region;
    if (layout.orientation === 'portrait') applyPortraitRightColumn(host, layout);
    else restoreDs3RightColumn(host);
    root.setPosition(region.x, region.y, root.position.z);
    root.getComponent(UITransform)?.setContentSize(region.width, region.height);
    const background = root.getComponent(Graphics);
    if (background) {
        background.clear();
        background.fillColor = BACKGROUND;
        background.rect(-region.width / 2, -region.height / 2, region.width, region.height);
        background.fill();
    }
    return layout;
}

function buildRegion(host: Node): Node {
    const root = new Node(DS3_BLOODLINE_TREE_NODE_NAME);
    root.layer = host.layer;
    root.parent = host;
    root.addComponent(UITransform);
    root.addComponent(BlockInputEvents);
    root.addComponent(Graphics);
    return root;
}

/** 取得（或建立）命分頁左區；_subjectName、_stage 是舊祖先樹的參數，保留給既有呼叫端 */
export function ensureDs3BloodlineTree(host: Node, _subjectName: string, clanTierName: string, _stage?: MilestoneStage): Ds3LineagePanel {
    const root = host.getChildByName(DS3_BLOODLINE_TREE_NODE_NAME) ?? buildRegion(host);
    fitRegion(root, host);
    return { node: root, clanName: clanTierName, onCardPeek: null, loadForGeneral: () => Promise.resolve() };
}

/** 命分頁左區畫傳承／道場兩分頁；每次刷新在 ensureDs3BloodlineTree 之後呼叫 */
export function showDs3LineageTreePage(panel: Ds3LineagePanel, vm: LineageTreePageViewModel, translate: LineageTextTranslator, onDojoPageChange?: (shown: boolean) => void): Node {
    const self = vm.cells[0];
    return paintLineagePages(panel.node, {
        treeVm: vm,
        houseVm: lineageHouseViewModelFor(self?.id ?? '', self?.name ?? ''),
        translate,
        clanName: panel.clanName,
        onDrawLineageCard: openLineageCardGacha,
        dojoPort: localFakeDojoPort(dojoVisitStoreFromSession()),
        dojoIds: LOCAL_FAKE_DOJO_IDS,
        onDojoPageChange,
    });
}
