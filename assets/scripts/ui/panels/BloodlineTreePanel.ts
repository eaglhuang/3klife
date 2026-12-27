// @spec-source → DC-3-0004 | 資料中心架構規格書.md §2.3
import { _decorator, Button, Component, Label, Node, Sprite } from 'cc';
import { BloodlineGraph, PEDIGREE_SLOTS, type Pedigree, type PedigreeSlot } from '../../core/services/BloodlineGraph';
import { resolveFactorColor, type FactorColor } from '../../core/systems/FactorInheritance';
import { services } from '../../core/managers/ServiceLoader';
import { ancestorAvatarId, ancestorCardText, buildBloodlineTreeSlots, BloodlineTreeSlot, TREE_CARD_AVATAR, UNKNOWN_ANCESTOR_CARD_TEXT, sharedAncestorUids, TREE_CARD_KIN_FRAME } from '../../core/systems/BloodlineTreeSlots';
import { borrowGeneralAvatar, borrowSharedAncestorIcon } from '../core/GeneralAvatarLoader';
import { borrowInto, dropBorrow } from '../core/AvatarBorrows';
import { bindAvatarTalk } from '../core/AvatarTalkBubble';
import { treeAvatarSource } from '../../core/systems/BloodlineTreeAvatarBudget';
import { treeCardNodeName } from '../../core/systems/BloodlineTreeBinding';
import { buildNodeCards } from '../../core/systems/BloodlineNodeCards';
import { redrawBloodlineTreeConnections } from '../components/BloodlineTreeLines';
import { ancestorPeekView, isAncestorRevealed, type AncestorPeekView } from '../../core/systems/AncestorTreeLayout';
import { kinshipScanVisible, type MilestoneStage } from '../../core/systems/FamilyMilestone';
import { bloodlineTreeRowVisible, toggleBloodlineTreeMode, type BloodlineTreeViewMode } from '../../core/systems/BloodlineTreeViewMode';

const { ccclass, property } = _decorator;

/** peek 需要的祖先欄位（PersonRecord 的子集） */
type PeekPerson = { name: string; faction: string; core_tags?: string[]; is_virtual: boolean };

/**
 * BloodlineTreePanel — 祖先樹 UI 元件
 *
 * 從 PersonRegistry (BloodlineGraph) 讀取祖先資料渲染樹狀 UI，
 * 取代直接讀取 Ancestors_JSON 嵌套結構的舊做法。
 *
 * Unity 對照：類似一個自定義 UIDocument 綁定器，
 * 以扁平的 Dictionary<uid, PersonRecord> 查表取代嵌套 ScriptableObject 樹。
 *
 * Prefab 接線：
 *   gen1Container → 曾祖父母容器（8 個子節點命名 NodeCard_G1_0..7，各含 Txt Label）
 *   gen2Container → 祖父母容器  （4 個子節點命名 NodeCard_G2_0..3，各含 Txt Label）
 *   gen3Container → 父母容器    （2 個子節點命名 NodeCard_G3_0..1，各含 Txt Label）
 */
@ccclass('BloodlineTreePanel')
export class BloodlineTreePanel extends Component {
    /** 曾祖父母容器（depth 3，8 個祖先槽） */
    @property(Node)
    gen1Container: Node | null = null;

    /** 祖父母容器（depth 2，4 個祖先槽） */
    @property(Node)
    gen2Container: Node | null = null;

    /** 父母容器（depth 1，2 個祖先槽） */
    @property(Node)
    gen3Container: Node | null = null;

    /** 最近一次載入的 14 人祖譜（依位置），供連線取色（PROG-2-1279） */
    private _pedigree: Pedigree | null = null;
    /** 點擊祖先卡時的 peek 回呼；由命頁 ChildPanel 設定（PROG-2-1278） */
    onCardPeek: ((view: AncestorPeekView) => void) | null = null;
    /** 簡化／專家顯示模式；面板本身預設 expert，掛上切換鈕時改為簡化（PROG-2-1731、PROG-2-1899） */
    private _viewMode: BloodlineTreeViewMode = 'expert';
    private _stage: MilestoneStage = 4;
    private _kinUids: ReadonlySet<string> = new Set<string>();
    /** 頭像是非同步載入；切換武將後，上一位還沒載完的頭像不能蓋上來 */
    private _avatarSeq = 0;

    get viewMode(): BloodlineTreeViewMode {
        return this._viewMode;
    }

    get milestoneStage(): MilestoneStage {
        return this._stage;
    }

    /** 切換簡化（父母＋祖父母）／專家（14 人）顯示，並重畫連線 */
    setViewMode(mode: BloodlineTreeViewMode): void {
        this._viewMode = mode;
        this._applyViewMode();
        this._redrawLines();
    }

    /** 家族階段再疊在顯示模式上（總綱 M_stage 表）；未設定時視為全開 */
    setMilestoneStage(stage: MilestoneStage): void {
        this._stage = stage;
        this._applyViewMode();
    }

    toggleViewMode(): BloodlineTreeViewMode {
        this.setViewMode(toggleBloodlineTreeMode(this._viewMode));
        return this._viewMode;
    }

    /**
     * 根據武將 uid 載入並渲染 3 代祖先樹。
     *
     * 呼叫 BloodlineGraph.getPedigree() 取得 14 個位置的祖先 uid（缺人或近親都不會錯位，和連線取色同一份），
     * 再以 getPerson() 從 PersonRegistry 查表取得各祖先顯示資料。
     * 不再直接讀取 Ancestors_JSON 嵌套結構。
     */
    async loadForGeneral(uid: string): Promise<void> {
        const graph = BloodlineGraph.getInstance();
        if (!graph.isLoaded) {
            await graph.loadRegistry();
        }
        // loadRegistry 會清空血統圖，名冊裡的親子要在這之後補回來
        services().breeding.syncGraphFromRoster();
        // 主因子名稱與連線顏色都要查字典；字典也是用到才載入
        if (!services().session.factorDictionary) {
            await services().loadFactorDictionary();
        }

        // PEDIGREE_SLOTS 排列：index 0-1 = 父母、2-5 = 祖父母、6-13 = 曾祖父母
        const pedigree = graph.getPedigree(uid);
        this._avatarSeq++;
        const uids = PEDIGREE_SLOTS.map((slot) => pedigree[slot]);
        const slots = buildBloodlineTreeSlots(uids);
        this._kinUids = kinshipScanVisible(this._stage) ? sharedAncestorUids(uids) : new Set<string>();

        this._fillContainer(this.gen3Container, 3, slots.gen3, graph);
        this._fillContainer(this.gen2Container, 2, slots.gen2, graph);
        this._fillContainer(this.gen1Container, 1, slots.gen1, graph);
        this._pedigree = pedigree;
        this._applyViewMode();
        this._redrawLines();
    }

    /** 清除所有祖先樹標籤（切換武將時呼叫） */
    clear(): void {
        this._avatarSeq++;
        this._kinUids = new Set<string>();
        const slots = buildBloodlineTreeSlots([]);
        this._fillContainer(this.gen3Container, 3, slots.gen3, BloodlineGraph.getInstance());
        this._fillContainer(this.gen2Container, 2, slots.gen2, BloodlineGraph.getInstance());
        this._fillContainer(this.gen1Container, 1, slots.gen1, BloodlineGraph.getInstance());
    }

    // ---- private ----

    /** 依模式顯示／隱藏各代容器（gen3 = 父母、gen2 = 祖父母、gen1 = 曾祖父母） */
    private _applyViewMode(): void {
        if (this.gen3Container) this.gen3Container.active = this._generationVisible(1);
        if (this.gen2Container) this.gen2Container.active = this._generationVisible(2);
        if (this.gen1Container) this.gen1Container.active = this._generationVisible(3);
    }

    private _generationVisible(generation: 1 | 2 | 3): boolean {
        return bloodlineTreeRowVisible(generation, this._viewMode, this._stage);
    }

    /**
     * 依卡片實際位置重畫父子連線（PROG-2-1279）。延後一幀，等版面排好再讀座標。
     * 連線色：祖先格位取 gene_refs 第一個因子的色系；無因子或解析失敗為 null（中性灰）。
     */
    private _redrawLines(): void {
        this.scheduleOnce(() => {
            redrawBloodlineTreeConnections(this.node, buildNodeCards({}), (child) => this._ancestorColor(child));
        }, 0);
    }

    private _ancestorColor(slot: PedigreeSlot): FactorColor | null {
        const uid = this._pedigree?.[slot];
        if (!uid) return null;
        return this._colorOfPerson(BloodlineGraph.getInstance().getPerson(uid));
    }

    /** 人物的因子色：取 gene_refs 第一個因子的色系；沒有因子或解析失敗為 null（中性灰）。 */
    private _colorOfPerson(person: { gene_refs?: string[] } | null | undefined): FactorColor | null {
        const factorId = person?.gene_refs?.[0];
        if (!factorId) return null;
        let dictionary;
        try {
            dictionary = services().session.factorDictionary;
        } catch {
            dictionary = undefined;
        }
        return resolveFactorColor(factorId, dictionary);
    }

    private _fillContainer(
        container: Node | null,
        row: 1 | 2 | 3,
        slots: BloodlineTreeSlot[],
        graph: BloodlineGraph
    ): void {
        if (!container) return;
        for (let i = 0; i < slots.length; i++) {
            const uid = slots[i].uid;
            const person = uid ? graph.getPerson(uid) : null;
            const cardNode = container.getChildByPath(treeCardNodeName(row, i));
            if (cardNode) {
                this._bindPeek(cardNode, person, this._colorOfPerson(person));
                this._bindAvatar(cardNode, person, row);
                const kinFrame = cardNode.getChildByName(TREE_CARD_KIN_FRAME);
                if (kinFrame) kinFrame.active = !!uid && this._kinUids.has(uid);
            }
            const txtNode = container.getChildByPath(`${treeCardNodeName(row, i)}/Txt`);
            if (!txtNode) continue;
            const label = txtNode.getComponent(Label);
            if (!label) continue;
            label.string = person ? this._formatAncestorLabel(person) : UNKNOWN_ANCESTOR_CARD_TEXT;
        }
    }

    /**
     * 版面沒有 Avatar 節點的卡片（結緣畫面的舊版樹）不處理。
     * 效能防呆（BUI-07）：只有父母排載真頭像，1、2 代先祖用共用剪影，避免整棵樹 14 張貼圖。
     */
    private _bindAvatar(cardNode: Node, person: { uid: string; is_virtual?: boolean } | null, row: 1 | 2 | 3): void {
        const holder = cardNode.getChildByName(TREE_CARD_AVATAR.nodeName);
        if (!holder) return;
        const id = ancestorAvatarId(person);
        holder.active = !!id;
        cardNode.getChildByName('Txt')?.setPosition(0, id ? TREE_CARD_AVATAR.textOffsetY : 0, 0);
        const sprite = holder.getComponentInChildren(Sprite);
        if (!sprite) return;
        if (!id) { sprite.spriteFrame = null; dropBorrow(sprite.node); return; }
        sprite.spriteFrame = null;
        dropBorrow(sprite.node);
        bindAvatarTalk(holder, id);
        const seq = this._avatarSeq;
        const load = borrowInto(sprite.node, () => (treeAvatarSource(row, person) === 'REAL' ? borrowGeneralAvatar(id) : borrowSharedAncestorIcon(id)));
        void load.then((frame) => {
            if (frame && seq === this._avatarSeq && sprite.isValid) sprite.spriteFrame = frame;
        });
    }

    /** 點擊卡片發出 peek；removeAll 避免重新填充時疊加多個回呼 */
    private _bindPeek(cardNode: Node, person: PeekPerson | null, color: FactorColor | null): void {
        const button = cardNode.getComponent(Button) ?? cardNode.addComponent(Button);
        button.node.off(Button.EventType.CLICK);
        button.node.on(Button.EventType.CLICK, () => this._emitPeek(person, color));
    }

    private _emitPeek(person: PeekPerson | null, color: FactorColor | null): void {
        if (!this.onCardPeek) return;
        const source = person
            ? { name: person.name, faction: this._formatFaction(person.faction), core_tags: person.core_tags }
            : null;
        this.onCardPeek(ancestorPeekView(source, person ? isAncestorRevealed(person) : false, color));
    }

    private _formatAncestorLabel(person: { uid: string; name: string; gene_refs: string[]; ep_base: number }): string {
        return ancestorCardText(person.name, this._currentEp(person), this._mainFactorName(person.gene_refs?.[0]));
    }

    /** 登記血統時的 EP 只是出生值；還在名冊的人用目前的 EP */
    private _currentEp(person: { uid: string; ep_base: number }): number {
        try {
            return services().session.roster.find((general) => general.id === person.uid)?.ep ?? person.ep_base;
        } catch {
            return person.ep_base;
        }
    }

    private _mainFactorName(factorId: string | undefined): string | null {
        if (!factorId) return null;
        try {
            return services().session.factorDictionary?.get(factorId)?.displayName ?? null;
        } catch {
            return null;
        }
    }

    private _formatFaction(faction: string): string {
        switch (faction) {
            case 'player': return '玩家';
            case 'enemy': return '敵方';
            case 'wei': return '魏';
            case 'shu': return '蜀';
            case 'wu': return '吳';
            case 'neutral': return '中立';
            default: return faction || '未知';
        }
    }
}
