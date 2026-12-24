// @spec-source → 家族傳承雙層規格書.md (doc_spec_1495) §12.1 人物頁「命・傳承」；character_v3 命分頁左區
/**
 * Ds3BloodlineTree — 人物頁命分頁的左區：傳承／道場兩分頁（取代舊 14 祖先樹）。
 *
 * 轉換器只抓預設分頁，命分頁才出現的左區不會進版面檔，所以在 host 上用程式建出節點；
 * 這裡只管左區底板與位置，分頁內容在 LineagePagesView。
 * 檔名與底板節點名沿用舊名（LobbyScene 與線上試玩檢查依賴）。
 */
import { BlockInputEvents, Color, Graphics, Node, UITransform } from 'cc';
import type { AncestorPeekView } from '../../../core/systems/AncestorTreeLayout';
import type { MilestoneStage } from '../../../core/systems/FamilyMilestone';
import type { LineageTreePageViewModel } from '../../../core/systems/LineageTreePageModel';
import type { PopupSpeakerPlacement } from '../../core/PopupGeneralSpeaker';
import { openLineageCardGacha } from '../lineage/LineageCardDrawOpener';
import { dojoVisitStoreFromSession, lineageHouseViewModelFor, paintLineagePages } from '../lineage/LineagePagesView';
import { LOCAL_FAKE_DOJO_IDS, localFakeDojoPort } from '../../../core/api/dojo/LocalFakeDojoTable';
import type { LineageTextTranslator } from '../lineage/LineageTreePageView';
import { DS3_DESIGN_HEIGHT, DS3_DESIGN_WIDTH, ds3BloodlineRegion } from './Ds3BloodlineTreeGeometry';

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

/** 依主體尺寸把左區撐滿（左到右欄、上到下），並重畫底板 */
function fitRegion(root: Node, host: Node): void {
    const hostTransform = host.getComponent(UITransform);
    const region = ds3BloodlineRegion(hostTransform?.width ?? DS3_DESIGN_WIDTH, hostTransform?.height ?? DS3_DESIGN_HEIGHT);
    root.setPosition(region.x, 0, root.position.z);
    root.getComponent(UITransform)?.setContentSize(region.width, region.height);
    const background = root.getComponent(Graphics);
    if (!background) return;
    background.clear();
    background.fillColor = BACKGROUND;
    background.rect(-region.width / 2, -region.height / 2, region.width, region.height);
    background.fill();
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
