/**
 * DuelSparPanel.ts — 玩家切磋的 Cocos 端（?qduel=1，PROG-2-10231）
 *
 * 彈窗走 ui/kit（uiConfirm 選模式與結果、mountUiPopup＋mountUiButton 選己方武將，超過一頁可翻頁）。
 * 演出用 DuelStageView 畫真武將頭像（Q 頭圖；沒有的用彩色方塊），並在上方寫出兩人名字。
 * 頭像用本面板自己的池子：播完 stop 時 clearFaceFrames 還回，不留貼圖。
 * 流程狀態由本實例的 SparFlowRunner 持有；destroy() 會放掉所有待決的彈窗與演出，流程以 null 結束。
 */
import { _decorator, Color, Component, Label, Node, SpriteFrame, UITransform } from 'cc';
import clipsJson from '../../../../resources/data/q-motion-clips.json';
import budgetJson from '../../../../resources/data/q-anim-budget.json';
import { QAnimManager } from '../../../shared/presentation/anim/QAnimManager';
import type { QAnimBudget, QClipLibrary } from '../../../shared/presentation/anim/types';
import { QActorPool } from '../../../shared/presentation/anim/QActorPool';
import { QHeadView } from '../../../shared/presentation/anim/cocos/QAnimCocosView';
import { DuelStageView } from '../../../shared/presentation/duel/cocos/DuelStageView';
import { DEFAULT_DUEL_CONFIG } from '../../../core/life/duel/DuelSim';
import { SparFlowRunner, sparPickPage, type SparFlowView, type SparCandidate, type SparPair } from '../../../core/life/duel/DuelSparFlow';
import { SPAR_FRIENDLY_INJURY_CHANCE } from '../../../core/life/duel/DuelSpar';
import type { DuelMode, DuelSide } from '../../../shared/presentation/duel/DuelTypes';
import type { SparSettleOutcome } from '../../../core/life/duel/DuelSpar';
import { mountUiPopup, uiConfirm, type UiPopupHandle } from '../../kit/UiPopup';
import { mountUiButton, type UiButtonHandle } from '../../kit/UiButton';
import { qHeadPath } from './LifeLayerUi';
import { services } from '../../../core/managers/ServiceLoader';
import type { ResourceScope } from '../../../core/systems/ResourceScope';

const { ccclass } = _decorator;

/** 舞台每幀更新：掛在舞台節點上，宿主先更新動畫管理器再更新舞台（同 DuelStageDemo 的順序）。 */
@ccclass('DuelSparStageHost')
export class DuelSparStageHost extends Component {
    onTick: ((dt: number) => void) | null = null;
    update(dt: number): void {
        this.onTick?.(dt);
    }
}

const PICK_PAGE = 6;
const PICK_ROW_H = 56;

export class DuelSparPanel {
    /** 流程狀態：與本面板同生命週期 */
    readonly runner = new SparFlowRunner();
    private anim: QAnimManager | null = null;
    private stage: DuelStageView | null = null;
    private stageNode: Node | null = null;
    private nameLabel: Label | null = null;
    private headPool: QActorPool<QHeadView> | null = null;
    private popup: UiPopupHandle | null = null;
    private rows: UiButtonHandle[] = [];
    private pendingCancel = new Set<() => void>();
    private playToken = 0;
    private destroyed = false;

    constructor(private readonly parent: Node, private readonly t: (key: string, ...args: string[]) => string) {}

    /** 流程要用的 view。 */
    view(): SparFlowView {
        return {
            pickMode: () => this.pickMode(),
            pickOwn: (c) => this.pickOwn(c),
            playStage: (o, pair, done) => this.play(o, pair, done),
            showText: (text) => this.showText(text),
        };
    }

    /** 包一層：畫面銷毀時待決的 Promise 以 fallback 結束。 */
    private wait<T>(p: Promise<T>, fallback: T): Promise<T> {
        return new Promise<T>((resolve) => {
            const cancel = (): void => { this.pendingCancel.delete(cancel); resolve(fallback); };
            this.pendingCancel.add(cancel);
            p.then((v) => { this.pendingCancel.delete(cancel); resolve(v); }, () => { this.pendingCancel.delete(cancel); resolve(fallback); });
        });
    }

    private pickMode(): Promise<DuelMode | null> {
        return this.wait(uiConfirm(this.parent, {
            key: 'lifeQDuelMode',
            title: { literal: this.t('life.qduel.mode.title') },
            body: { literal: this.t('life.qduel.mode.body', String(Math.round(SPAR_FRIENDLY_INJURY_CHANCE * 100)) + '%') },
            confirm: { literal: this.t('life.qduel.mode.serious') },
            cancel: { literal: this.t('life.qduel.mode.friendly') },
        }).then((r): DuelMode | null => (r === 'confirm' ? 'serious' : r === 'cancel' ? 'friendly' : null)), null);
    }

    private pickOwn(candidates: readonly SparCandidate[]): Promise<string | null> {
        return this.pickFromList(this.t('life.qduel.pick.title'), candidates.map((c) => ({ id: c.general.id, name: c.name })));
    }

    /** 找人切磋（道場）：列出可應戰的對手，附接受度文字。 */
    pickOpponent(items: readonly { id: string; name: string; label: string }[]): Promise<string | null> {
        if (items.length === 0) {
            // 名單為空：說明文字，按確定關閉（回 null）
            return this.wait(uiConfirm(this.parent, {
                key: 'lifeQDuelEmpty',
                title: { literal: this.t('life.qduel.dojo.pickOpp.title') },
                body: { literal: this.t('life.qduel.dojo.pickOpp.empty') },
                confirm: { literal: this.t('life.qduel.dojo.pickOpp.ok') },
            }).then(() => null), null);
        }
        return this.pickFromList(this.t('life.qduel.dojo.pickOpp.title'), items.map((i) => ({ id: i.id, name: `${i.name}（${i.label}）` })));
    }

    /** 分頁名單：每頁 PICK_PAGE 人，超過一頁有上一頁／下一頁。 */
    private pickFromList(title: string, items: readonly { id: string; name: string }[]): Promise<string | null> {
        this.closePick();
        let page = 0;
        return this.wait(new Promise<string | null>((resolve) => {
            let done = false;
            const finish = (id: string | null): void => {
                if (done) return;
                done = true;
                this.closePick();
                resolve(id);
            };
            const popup = mountUiPopup(this.parent, {
                key: 'lifeQDuelPick',
                size: 'medium',
                title: { literal: title },
                close: { corner: true, mask: true },
                back: false,
            }, (ev) => {
                if (ev.type === 'close') finish(null);
            });
            this.popup = popup;
            const size = popup.contentSize();
            const renderPage = (): void => {
                for (const r of this.rows) r.destroy();
                this.rows = [];
                const pg = sparPickPage(items.length, page, PICK_PAGE);
                page = pg.page;
                items.slice(pg.from, pg.to).forEach((c, i) => {
                    const row = mountUiButton(popup.content, { id: `qduel.pick.${i}`, role: 'secondary', text: { literal: c.name } }, (ev) => {
                        if (ev.type === 'press') finish(c.id);
                    });
                    row.place(0, size.height / 2 - PICK_ROW_H * (i + 1), size.width - 40, PICK_ROW_H);
                    this.rows.push(row);
                });
                if (pg.pages > 1) {
                    const navY = -size.height / 2 + PICK_ROW_H / 2;
                    if (page > 0) {
                        const prev = mountUiButton(popup.content, { id: 'qduel.nav.prev', role: 'tertiary', text: { literal: this.t('life.qduel.pick.prev') } }, (ev) => {
                            if (ev.type === 'press') { page -= 1; renderPage(); }
                        });
                        prev.place(-size.width / 4, navY, size.width / 2 - 24, PICK_ROW_H);
                        this.rows.push(prev);
                    }
                    if (page < pg.pages - 1) {
                        const next = mountUiButton(popup.content, { id: 'qduel.nav.next', role: 'tertiary', text: { literal: this.t('life.qduel.pick.next') } }, (ev) => {
                            if (ev.type === 'press') { page += 1; renderPage(); }
                        });
                        next.place(size.width / 4, navY, size.width / 2 - 24, PICK_ROW_H);
                        this.rows.push(next);
                    }
                }
            };
            renderPage();
        }), null);
    }

    private closePick(): void {
        for (const r of this.rows) r.destroy();
        this.rows = [];
        this.popup?.destroy();
        this.popup = null;
    }

    private ensureStage(): DuelStageView {
        if (this.stage) return this.stage;
        this.anim = new QAnimManager(clipsJson as unknown as QClipLibrary, budgetJson as unknown as QAnimBudget, { tier: 'high' });
        // 頭像池：還回時清掉頭像貼圖，不留引用
        this.headPool = new QActorPool<QHeadView>(() => new QHeadView(), 4, (v) => {
            v.clearFaceFrames();
            v.root.active = false;
            v.root.removeFromParent();
        });
        const node = new Node('DuelSparStage');
        node.layer = this.parent.layer;
        node.addComponent(UITransform).setContentSize(900, 400);
        this.parent.addChild(node);
        const host = node.addComponent(DuelSparStageHost);
        const anim = this.anim;
        this.stageNode = node;
        this.stage = new DuelStageView(node, anim, DEFAULT_DUEL_CONFIG, this.headPool);
        const stage = this.stage;
        host.onTick = (dt) => { anim.update(dt); stage.update(dt); };
        const nn = new Node('DuelSparNames');
        nn.layer = this.parent.layer;
        nn.addComponent(UITransform).setContentSize(900, 40);
        this.nameLabel = nn.addComponent(Label);
        this.nameLabel.fontSize = 24;
        this.nameLabel.color = new Color(255, 255, 255, 255);
        nn.setPosition(0, 80 * 2.4, 0);
        node.addChild(nn);
        node.active = false;
        return this.stage;
    }

    /** 讀兩人的 Q 頭圖；沒有的回 null（用彩色方塊，名字照樣寫在上方）。 */
    private loadFrames(res: ResourceScope, ids: readonly string[]): Promise<(SpriteFrame | null)[]> {
        return Promise.all(ids.map((id): Promise<SpriteFrame | null> => {
            const path = qHeadPath(id, null);
            if (!path) return Promise.resolve(null);
            return res.load<SpriteFrame>(path, 'sprite').then((lease) => lease?.asset ?? null, () => null);
        }));
    }

    private play(o: SparSettleOutcome, pair: SparPair, done: () => void): void {
        if (!o.result) { done(); return; }
        const token = ++this.playToken;
        // 這一場借的頭像；演完或取消時先停舞台（清掉引用）再一次還清
        const res = services().resource.scope('DuelSparPanel');
        let finished = false;
        const finish = (): void => {
            if (finished) return;
            finished = true;
            this.pendingCancel.delete(cancelPlay);
            if (this.stage) this.stage.stop();
            if (this.stageNode) this.stageNode.active = false;
            res.dispose();
            done();
        };
        const cancelPlay = (): void => finish();
        this.pendingCancel.add(cancelPlay);
        void this.loadFrames(res, [pair.ownId, pair.oppId]).then(([fa, fb]) => {
            if (finished) return;
            if (this.destroyed || token !== this.playToken) { finish(); return; }
            const stage = this.ensureStage();
            if (!this.stageNode) { finish(); return; }
            if (this.nameLabel) this.nameLabel.string = this.t('life.qduel.stage.vs', pair.ownName, pair.oppName);
            this.stageNode.active = true;
            const avatars: Partial<Record<DuelSide, SpriteFrame>> = {};
            if (fa) avatars.a = fa;
            if (fb) avatars.b = fb;
            const badges: Partial<Record<DuelSide, string>> = {};
            if (!fa) badges.a = pair.ownName.charAt(0);
            if (!fb) badges.b = pair.oppName.charAt(0);
            const ok = stage.start(o.result!, {
                headH: 80,
                colors: [new Color(110, 170, 230, 255), new Color(232, 120, 90, 255)],
                speed: 1,
                avatars,
                badges,
            }, finish);
            if (!ok) finish();
        });
    }

    private showText(text: string): Promise<void> {
        return this.wait(uiConfirm(this.parent, {
            key: 'lifeQDuelResult',
            title: { literal: this.t('life.qduel.result.title') },
            body: { literal: text },
            confirm: { literal: this.t('life.qduel.result.ok') },
        }).then(() => undefined), undefined);
    }

    /** 畫面離開或銷毀時呼叫：放掉待決彈窗與演出、作廢進行中的流程、釋放舞台。 */
    destroy(): void {
        if (this.destroyed) return;
        this.destroyed = true;
        this.playToken += 1;
        this.runner.reset();
        for (const c of Array.from(this.pendingCancel)) c();
        this.pendingCancel.clear();
        this.closePick();
        this.stage?.stop();
        this.stage = null;
        this.stageNode?.destroy();
        this.stageNode = null;
        this.nameLabel = null;
        this.headPool = null;
        this.anim = null;
    }
}
