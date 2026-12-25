// @spec-source → 家族傳承雙層規格書.md (doc_spec_1495) §12.1 人物頁「命・傳承」；character_v3 命分頁左區
/**
 * Ds3BloodlineTree — 人物頁命分頁的左區：傳承／道場兩分頁（取代舊 14 祖先樹）。
 *
 * 轉換器只抓預設分頁，命分頁才出現的左區不會進版面檔，所以在 host 上用程式建出節點；
 * 這裡只管左區底板與位置，分頁內容在 LineagePagesView。
 * 檔名與底板節點名沿用舊名（LobbyScene 與線上試玩檢查依賴）。
 */
import { BlockInputEvents, Color, Graphics, Node, sys, UITransform, view } from 'cc';
import type { AncestorPeekView } from '../../../core/systems/AncestorTreeLayout';
import type { MilestoneStage } from '../../../core/systems/FamilyMilestone';
import type { LineageTreePageViewModel } from '../../../core/systems/LineageTreePageModel';
import type { PopupSpeakerPlacement } from '../../core/PopupGeneralSpeaker';
import { openLineageCardGacha } from '../lineage/LineageCardDrawOpener';
import { dojoVisitStoreFromSession, lineageHouseViewModelFor, paintLineagePages } from '../lineage/LineagePagesView';
import { LOCAL_FAKE_DOJO_IDS, localFakeDojoPort } from '../../../core/api/dojo/LocalFakeDojoTable';
import type { LineageTextTranslator } from '../lineage/LineageTreePageView';
import { computeSafeInsets } from '../../../shared/cutin/cutinSupport';
import { setMaterialScope } from '../../core/MaterialPlateLogic';
import { ds3BloodlineLayout, type Ds3BloodlineScreen } from './Ds3BloodlineTreeGeometry';

export const DS3_BLOODLINE_TREE_NODE_NAME = 'Ds3BloodlineTree';

/** 讀不到畫布尺寸時的備援（版面根節點 1920×1080） */
const DS3_DESIGN_WIDTH = 1920;
const DS3_DESIGN_HEIGHT = 1080;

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

export interface Ds3BloodlineTreeOptions {
    /** 直拿底列「返回」：左區蓋滿畫面時的出口 */
    onBack?: () => void;
    /** 道場頁「找人」鈕 */
    onFindPerson?: () => void;
    /** 每次排版（含轉向）回報是否直拿，呼叫端用來收放疊在左區上的附加節點 */
    onLayout?: (portrait: boolean) => void;
}

const OPTIONS = new WeakMap<Node, Ds3BloodlineTreeOptions>();

function screenOf(host: Node): Ds3BloodlineScreen {
    const size = host.getComponent(UITransform);
    const visible = view?.getVisibleSize?.();
    const world = host.worldPosition;
    if (!visible || !world) {
        return {
            viewWidth: size?.width ?? DS3_DESIGN_WIDTH, viewHeight: size?.height ?? DS3_DESIGN_HEIGHT,
            insets: { left: 0, right: 0, top: 0, bottom: 0 }, hostX: 0, hostY: 0, hostScale: 1,
        };
    }
    return {
        viewWidth: visible.width, viewHeight: visible.height,
        insets: computeSafeInsets(visible, sys?.getSafeAreaRect?.() ?? null),
        hostX: world.x - visible.width / 2, hostY: world.y - visible.height / 2,
        hostScale: host.worldScale?.x || 1,
    };
}

/** 依畫布可見區擺左區並重畫底板 */
function fitRegion(root: Node, host: Node): void {
    const layout = ds3BloodlineLayout(screenOf(host));
    root.setScale(layout.scale, layout.scale, 1);
    root.setPosition(layout.x, layout.y, root.position.z);
    root.getComponent(UITransform)?.setContentSize(layout.width, layout.height);
    const background = root.getComponent(Graphics);
    if (background) {
        const b = layout.backdrop;
        background.clear();
        background.fillColor = BACKGROUND;
        background.rect(b.x - b.width / 2, b.y - b.height / 2, b.width, b.height);
        background.fill();
    }
    OPTIONS.get(root)?.onLayout?.(layout.orientation === 'portrait');
}

/** 轉向、網址列收合、整頁縮放套上或解除後重排；方向管理器有 150ms 防抖，所以隔一小段再排一次 */
function watchResize(root: Node, host: Node): void {
    const pending = new Set<number>();
    const refit = (): void => {
        for (const delay of [0, 250]) {
            if (pending.has(delay)) continue;
            pending.add(delay);
            setTimeout(() => {
                pending.delete(delay);
                if (root.isValid && host.isValid && root.active) fitRegion(root, host);
            }, delay);
        }
    };
    const parent = host.parent;
    view?.on?.('canvas-resize', refit);
    view?.on?.('design-resolution-changed', refit);
    host.on(Node.EventType.SIZE_CHANGED, refit);
    host.on(Node.EventType.TRANSFORM_CHANGED, refit);
    parent?.on(Node.EventType.SIZE_CHANGED, refit);
    root.once(Node.EventType.NODE_DESTROYED, () => {
        view?.off?.('canvas-resize', refit);
        view?.off?.('design-resolution-changed', refit);
        // 換場景時宿主與父節點常先銷毀，事件處理器已清掉，再 off 會丟例外
        if (host.isValid) {
            host.off(Node.EventType.SIZE_CHANGED, refit);
            host.off(Node.EventType.TRANSFORM_CHANGED, refit);
        }
        if (parent?.isValid) parent.off(Node.EventType.SIZE_CHANGED, refit);
    });
}

function buildRegion(host: Node): Node {
    const root = new Node(DS3_BLOODLINE_TREE_NODE_NAME);
    root.layer = host.layer;
    root.parent = host;
    root.addComponent(UITransform);
    root.addComponent(BlockInputEvents);
    root.addComponent(Graphics);
    setMaterialScope(root, 'titan');
    watchResize(root, host);
    return root;
}

/** 取得（或建立）命分頁左區；_subjectName、_stage 是舊祖先樹的參數，保留給既有呼叫端 */
export function ensureDs3BloodlineTree(host: Node, _subjectName: string, clanTierName: string, _stage?: MilestoneStage, options: Ds3BloodlineTreeOptions = {}): Ds3LineagePanel {
    const root = host.getChildByName(DS3_BLOODLINE_TREE_NODE_NAME) ?? buildRegion(host);
    OPTIONS.set(root, options);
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
        onBack: OPTIONS.get(panel.node)?.onBack,
        onFindPerson: OPTIONS.get(panel.node)?.onFindPerson,
    });
}
