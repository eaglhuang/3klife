/**
 * LifeDuo100Player — 小互動 100 的演出：情境旁白＋兩人手勢與頭上圖示 → 兩顆大按鈕二選一（點旁邊略過）→ 結果泡泡。
 * 走 LifeMiniPlayer 同一個演員介面，街上與店內通用；不改好感、不存檔。
 */
import { EventTouch, Graphics, Node } from 'cc';
import type { Duo100Item } from '../../../core/life/LifeDuo100';
import { MaterialPlate } from '../../components/MaterialPlate';
import type { CityEmote } from '../LifeCityQHeadModel';
import { duo100PoseAt, layoutDuo100Choice } from '../LifeDuo100Stage';
import { REST_POSE } from '../LifeMiniModel';
import type { ActScript, ActSide } from '../LifeStreetAct';
import { paintCityEmote } from './LifeCityEmoteArt';
import { LIFE_DUO100_ZH } from './LifeDuo100Zh';
import { bubbleCap, paintBubble, removeLifeHeadBubble, showLifeHeadBubble } from './LifeHeadBubble';
import type { MiniPanelHost, MiniStageActor } from './LifeMiniPlayer';
import { hexToColor, makeButtonLabel, newUiNode, placeBox } from './LifeUiKit';

export interface Duo100PlayerOpts {
    a: MiniStageActor;
    b: MiniStageActor;
    /** a 面向 b 的方向 */
    facingA: 1 | -1;
    script: ActScript;
    item: Duo100Item;
    reduceMotion: boolean;
    panel: () => MiniPanelHost;
}

const EMOTE_NAME = 'LifeDuoEmote';
const RESULT_KEY = 'duo100-result';
const FILL = hexToColor('FFF8E7');
const EDGE = hexToColor('C8B48A');
const INK = hexToColor('3A2E1F');
/** 沒選就自己收掉 */
const ASK_SEC = 20;
const RESULT_SEC = 4;

export class LifeDuo100Player {
    private phase: 'play' | 'ask' | 'result' | 'done' = 'play';
    private t = 0;
    private panel: Node | null = null;
    private caption: Node | null = null;
    private captionShown = false;
    private emotes: Record<ActSide, { name: string; box: Node | null }> = { A: { name: '', box: null }, B: { name: '', box: null } };

    public constructor(private readonly o: Duo100PlayerOpts) {}

    public get done(): boolean { return this.phase === 'done'; }

    public tick(dt: number): void {
        if (this.phase === 'done') return;
        this.t += Math.max(0, Math.min(dt, 0.1));
        if (this.phase === 'play') {
            this.showCaption();
            const end = this.o.script.durationSec;
            this.apply(Math.min(this.t, end));
            if (this.t >= end) this.ask();
        } else if (this.phase === 'ask') {
            this.rest();
            if (this.t >= ASK_SEC) this.stop();
        } else {
            this.rest();
            if (this.t >= RESULT_SEC) this.stop();
        }
    }

    public stop(): void {
        if (this.phase === 'done') return;
        this.phase = 'done';
        this.closePanel();
        this.clearEmotes();
        removeLifeHeadBubble(RESULT_KEY);
        this.o.a.pose(null, this.o.facingA);
        this.o.b.pose(null, this.o.facingA === 1 ? -1 : 1);
    }

    private text(key: string): string {
        return this.o.panel().tr(key, LIFE_DUO100_ZH[key] ?? '');
    }

    private layout(): ReturnType<typeof layoutDuo100Choice> {
        const host = this.o.panel();
        const longest = Math.max(...this.o.item.choices.map((c) => this.text(c.textKey).length));
        return layoutDuo100Choice(host.w, host.h, longest, host.avoid);
    }

    private showCaption(): void {
        if (this.captionShown) return;
        this.captionShown = true;
        const text = this.o.item.introKey ? this.text(this.o.item.introKey) : '';
        const lay = this.layout();
        if (!text || !lay.fits) return;
        const r = lay.caption;
        const box = newUiNode('LifeDuoCaption', this.o.panel().parent);
        placeBox(box, r.x, r.y, r.w, r.h);
        this.paintBox(box, r.w, r.h);
        const font = Math.min(r.h * 0.45, (r.w - r.h) / Math.max(1, text.length));
        const lb = makeButtonLabel(box, INK, text, r.w, r.h, font);
        lb.fontSize = font;
        lb.lineHeight = Math.round(font * 1.2);
        this.caption = box;
    }

    private paintBox(node: Node, w: number, h: number): void {
        const g = node.addComponent(Graphics);
        g.fillColor = FILL;
        g.strokeColor = EDGE;
        g.lineWidth = 2;
        g.roundRect(0, 0, w, h, h * 0.18);
        g.fill();
        g.stroke();
    }

    private apply(t: number): void {
        const sides: ActSide[] = ['A', 'B'];
        for (let i = 0; i < sides.length; i++) {
            const side = sides[i];
            const actor = i === 0 ? this.o.a : this.o.b;
            const facing: 1 | -1 = i === 0 ? this.o.facingA : (this.o.facingA === 1 ? -1 : 1);
            const at = duo100PoseAt(this.o.script, side, t);
            actor.pose(this.o.reduceMotion ? REST_POSE : at.pose, facing);
            this.emote(side, actor, at.emote ?? '');
        }
    }

    private rest(): void {
        this.o.a.pose(REST_POSE, this.o.facingA);
        this.o.b.pose(REST_POSE, this.o.facingA === 1 ? -1 : 1);
    }

    private emote(side: ActSide, actor: MiniStageActor, name: string): void {
        const cur = this.emotes[side];
        if (cur.name === name) return;
        if (cur.box?.isValid) cur.box.destroy();
        cur.name = name;
        cur.box = null;
        const at = name && (side === 'A' || bubbleCap() > 1) ? actor.bubbleAt() : null;
        if (!at) return;
        const box = paintBubble(at.node, EMOTE_NAME, at.size, at.size, at.topY, FILL, EDGE);
        const icon = newUiNode('Emote', box);
        icon.setPosition(at.size / 2, at.size / 2, 0);
        paintCityEmote(icon.addComponent(Graphics), name as CityEmote, at.size * 0.34);
        cur.box = box;
    }

    private ask(): void {
        this.phase = 'ask';
        this.t = 0;
        this.clearEmotes();
        const host = this.o.panel();
        const texts = this.o.item.choices.map((c) => this.text(c.textKey));
        const lay = this.layout();
        if (!lay.fits) { this.stop(); return; }
        const root = newUiNode('LifeDuoChoice', host.parent);
        this.panel = root;
        // 旁邊空白：點一下略過
        const blank = newUiNode('LifeDuoSkip', root);
        placeBox(blank, -host.w / 2, -host.h / 2, host.w, host.h);
        blank.on(Node.EventType.TOUCH_START, (e: EventTouch) => { e.propagationStopped = true; });
        blank.on(Node.EventType.TOUCH_END, (e: EventTouch) => { e.propagationStopped = true; this.stop(); });
        for (let i = 0; i < lay.buttons.length && i < texts.length; i++) {
            const r = lay.buttons[i];
            const btn = newUiNode(`LifeDuoBtn_${i}`, root);
            placeBox(btn, r.x, r.y, r.w, r.h);
            this.paintBox(btn, r.w, r.h);
            const lb = makeButtonLabel(btn, INK, texts[i], r.w, r.h, lay.font);
            lb.fontSize = lay.font;
            lb.lineHeight = Math.round(lay.font * 1.2);
            btn.on(Node.EventType.TOUCH_START, (e: EventTouch) => { e.propagationStopped = true; });
            btn.on(Node.EventType.TOUCH_END, (e: EventTouch) => { e.propagationStopped = true; this.choose(i); });
            MaterialPlate.attach(btn, { material: 'porcelain', kind: 'sub' });
        }
    }

    private choose(index: number): void {
        const choice = this.o.item.choices[index];
        if (this.phase !== 'ask' || !choice) return;
        this.phase = 'result';
        this.t = 0;
        this.closePanel();
        const at = this.o.a.bubbleAt();
        if (at) showLifeHeadBubble(at.node, RESULT_KEY, this.text(choice.resultKey), at.topY);
    }

    private clearEmotes(): void {
        const sides: ActSide[] = ['A', 'B'];
        for (let i = 0; i < sides.length; i++) {
            const cur = this.emotes[sides[i]];
            if (cur.box?.isValid) cur.box.destroy();
            this.emotes[sides[i]] = { name: '', box: null };
        }
    }

    private closePanel(): void {
        if (this.panel && this.panel.isValid) this.panel.destroy();
        this.panel = null;
        if (this.caption && this.caption.isValid) this.caption.destroy();
        this.caption = null;
    }
}
