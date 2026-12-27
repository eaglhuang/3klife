/**
 * DuelStageDemo.ts — 生活層 Q 頭切磋 demo 元件（PROG-2-10231）
 *
 * 掛在任何 Canvas 子節點上即可（或執行期 addComponent）。自己持有一個 QAnimManager 與舞台，
 * 整個元件只有一個 update。對外：globalThis.__lifeDuel.run(mode, seed) 手動開一場（驗收截圖用）。
 * 結算走 startDuel：先扣 InteractionQuota 一次互動，再模擬；結果只顯示、不寫傷勢（傷勢由呼叫端經伺服器 API 寫）。
 */
import { _decorator, Color, Component, Label, Node, UITransform } from 'cc';
import clipsJson from '../../../resources/data/q-motion-clips.json';
import budgetJson from '../../../resources/data/q-anim-budget.json';
import { QAnimManager } from '../../shared/presentation/anim/QAnimManager';
import type { QAnimBudget, QClipLibrary } from '../../shared/presentation/anim/types';
import { startDuel } from '../../core/life/duel/DuelInvite';
import { DEFAULT_DUEL_CONFIG } from '../../core/life/duel/DuelSim';
import type { DuelFighter, DuelMode, DuelResult } from '../../shared/presentation/duel/DuelTypes';
import { services } from '../../core/managers/ServiceLoader';
import { InteractionQuota } from '../../core/life/InteractionQuota';
import { DuelStageView } from '../../shared/presentation/duel/cocos/DuelStageView';

const { ccclass, property } = _decorator;

const GUAN: DuelFighter = { id: 'guanyu', force: 97, intellect: 75 };
const ZHANG: DuelFighter = { id: 'zhangfei', force: 98, intellect: 30 };

@ccclass('DuelStageDemo')
export class DuelStageDemo extends Component {
    @property({ tooltip: '頭高 H（像素）' })
    headH = 80;

    @property({ tooltip: '切磋速度倍率' })
    speed = 1;

    private anim: QAnimManager | null = null;
    private stage: DuelStageView | null = null;
    private caption: Label | null = null;
    private readonly quota = new InteractionQuota();
    private seq = 0;

    onLoad(): void {
        const budget = budgetJson as unknown as QAnimBudget;
        this.anim = new QAnimManager(clipsJson as unknown as QClipLibrary, budget, { tier: 'high' });
        const stageNode = new Node('DuelStage');
        stageNode.layer = this.node.layer;
        stageNode.addComponent(UITransform).setContentSize(900, 400);
        this.node.addChild(stageNode);
        this.stage = new DuelStageView(stageNode, this.anim, DEFAULT_DUEL_CONFIG);
        const cn = new Node('DuelCaption');
        cn.layer = this.node.layer;
        cn.addComponent(UITransform).setContentSize(900, 40);
        this.caption = cn.addComponent(Label);
        this.caption.fontSize = 24;
        this.caption.color = new Color(255, 255, 255, 255);
        cn.setPosition(0, this.headH * 2.4, 0);
        this.node.addChild(cn);
        (globalThis as Record<string, unknown>)['__lifeDuel'] = { run: (mode?: DuelMode, seed?: number) => this.run(mode ?? 'serious', seed), demo: this };
    }

    /** 開一場：guanyu vs zhangfei；回傳是否成功開打（互動次數用完會回 false） */
    run(mode: DuelMode, seed?: number): boolean {
        if (!this.stage || this.stage.playing) return false;
        const s = seed ?? 1000 + ++this.seq;
        const out = startDuel({ a: GUAN, b: ZHANG, mode, seed: s }, { id: ZHANG.id, age: 30, inviterAge: 30 }, true, this.quota);
        if (!out.started || !out.result) {
            this.setCaption(this.t('life.duel.caption.noQuota', out.reason ?? ''));
            return false;
        }
        this.setCaption(this.t('life.duel.caption.start', this.t(mode === 'friendly' ? 'life.duel.mode.friendly' : 'life.duel.mode.serious'), String(this.quota.freeRemaining)));
        return this.stage.start(out.result, { headH: this.headH, colors: [new Color(110, 170, 230, 255), new Color(232, 120, 90, 255)], speed: this.speed }, (r) => this.onDone(r));
    }

    private onDone(r: DuelResult): void {
        const name = (id: string): string => this.t(id === 'guanyu' ? 'life.duel.name.guanyu' : 'life.duel.name.zhangfei');
        const who = r.winner === 'a' ? this.t('life.duel.result.a', name('guanyu')) : r.winner === 'b' ? this.t('life.duel.result.b', name('zhangfei')) : this.t('life.duel.result.draw');
        const hurt = r.injury
            ? this.t('life.duel.injury.hurt', name(r.injury.targetId), this.t(r.injury.level === 'severe' ? 'life.duel.injury.severe' : 'life.duel.injury.light'))
            : this.t('life.duel.injury.none');
        this.setCaption(this.t('life.duel.caption.result', who, String(r.rounds), this.t(`life.duel.tier.${r.outcomeTier}`), hurt));
    }

    /** 文字一律走 i18n（四語系），不寫死字串、不直接顯示內部代碼 */
    private t(key: string, ...args: string[]): string {
        return services().i18n.t(key, ...args);
    }

    private setCaption(text: string): void {
        if (this.caption) this.caption.string = text;
    }

    update(dt: number): void {
        if (!this.anim || !this.stage) return;
        this.anim.update(dt);
        this.stage.update(dt);
    }

    onDestroy(): void {
        const g = globalThis as Record<string, unknown>;
        if ((g['__lifeDuel'] as { demo?: unknown } | undefined)?.demo === this) delete g['__lifeDuel'];
        this.stage?.stop();
        this.stage = null;
        this.anim = null;
    }
}
