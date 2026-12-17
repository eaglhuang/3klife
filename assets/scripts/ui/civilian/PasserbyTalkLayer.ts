// @spec-source → 市井大街路人說話（PROG-2-12457）
/**
 * PasserbyTalkLayer — 路人泡泡：點一下說一句，走動時偶爾自己冒一句
 *
 *  - 泡泡節點只建 maxBubbles 個輪用；說話的人先停下腳步，說完再走；
 *  - 泡泡貼在頭上、尾巴短，避開武將、招牌與按鈕；被擋就這次不說，說到一半被擋就收起；
 *  - 台詞由 PasserbyLineService 按職業載入，setOnStreet(false) 或 dispose 時釋放。
 */
import { Color, Graphics, Label, Layers, Node, UITransform } from 'cc';
import type { PasserbyLineService } from '../../core/dialogue/PasserbyLineService';
import type { CivilianStreetLayer } from './CivilianStreetLayer';
import { bubbleSeconds, bubbleSize, isCovered, passerbyMood, placeBubble, rectsOverlap, tapLineKind } from './PasserbyTalkModel';
import type { BubbleSize, PasserbyTalkConfig, TalkRect } from './PasserbyTalkModel';

export interface PasserbyTalkHost {
    /** 街上看得到、可以放泡泡的範圍（街的座標，已扣掉左右滑） */
    view(): TalkRect;
    /** 武將、招牌、按鈕目前的矩形（街的座標） */
    avoid(): TalkRect[];
    portrait(): boolean;
    /** 有整頁蓋著時不要自己冒話 */
    paused(): boolean;
    clock(): { slotSeq: number; slot: number };
}

interface Bubble {
    node: Node;
    gfx: Graphics;
    label: Label;
    /** 說話的人；-1＝沒在用 */
    speaker: number;
    left: number;
    tapped: boolean;
    rect: TalkRect | null;
}

export class PasserbyTalkLayer {
    private readonly bubbles: Bubble[] = [];
    private readonly taps = new Map<number, number>();
    private onStreet = false;
    private wait = 4;
    private recheck = 0;
    /** 每次進出大街加一，讓晚到的台詞知道自己過期 */
    private epoch = 0;

    constructor(
        parent: Node,
        private readonly people: CivilianStreetLayer,
        private readonly lines: PasserbyLineService,
        private readonly cfg: PasserbyTalkConfig,
        private readonly host: PasserbyTalkHost,
    ) {
        for (let i = 0; i < cfg.maxBubbles; i++) {
            const node = new Node(`PasserbyBubble${i}`);
            node.layer = Layers.Enum.UI_2D;
            node.addComponent(UITransform);
            const gfx = node.addComponent(Graphics);
            const text = new Node('Text');
            text.layer = Layers.Enum.UI_2D;
            text.addComponent(UITransform);
            const label = text.addComponent(Label);
            label.color = new Color(52, 36, 22, 255);
            label.overflow = Label.Overflow.CLAMP;
            label.enableWrapText = true;
            label.horizontalAlign = Label.HorizontalAlign.CENTER;
            label.verticalAlign = Label.VerticalAlign.CENTER;
            node.addChild(text);
            node.active = false;
            parent.addChild(node);
            this.bubbles.push({ node, gfx, label, speaker: -1, left: 0, tapped: false, rect: null });
        }
    }

    /** 進出大街：進來才開台詞，離開收泡泡並釋放台詞檔；店內與其他場景不放路人 */
    public setOnStreet(on: boolean): void {
        this.people.setVisible(on);
        if (on === this.onStreet) return;
        this.onStreet = on;
        this.epoch += 1;
        if (on) { this.lines.open(); this.wait = 4; return; }
        this.hideAll();
        this.lines.close();
    }

    /** 點到路人就說一句；沒點到回 false */
    public tap(x: number, y: number): boolean {
        if (!this.onStreet) return false;
        const index = this.people.hitTest(x, y);
        if (index < 0) return false;
        void this.speak(index, true);
        return true;
    }

    public tick(dt: number): void {
        if (!this.onStreet) return;
        for (const b of this.bubbles) {
            if (b.speaker < 0) continue;
            b.left -= dt;
            if (b.left <= 0 || !this.people.isShown(b.speaker)) this.hide(b);
        }
        this.recheck -= dt;
        if (this.recheck <= 0) {
            this.recheck = 0.3;
            this.dropBlocked();
        }
        if (this.host.paused()) return;
        this.wait -= dt;
        if (this.wait > 0) return;
        const [min, max] = this.cfg.chatterSec;
        this.wait = min + Math.random() * (max - min);
        void this.chatter();
    }

    /** 版面重排後舊位置作廢 */
    public hideAll(): void {
        for (const b of this.bubbles) if (b.speaker >= 0) this.hide(b);
    }

    public dispose(): void {
        this.hideAll();
        this.onStreet = false;
        this.epoch += 1;
        this.lines.close();
    }

    /** 隨機找人開口；被擋住就換人，最多試 3 位 */
    private async chatter(): Promise<void> {
        if (this.bubbles.every((b) => b.speaker >= 0)) return;
        const view = this.host.view();
        const pool = this.people.shownIndexes().filter((i) => {
            const r = this.people.rectOf(i);
            return r.x >= view.x && r.x + r.w <= view.x + view.w && !this.bubbles.some((b) => b.speaker === i);
        });
        for (let i = 0; i < 3 && pool.length; i++) {
            const [who] = pool.splice(Math.floor(Math.random() * pool.length), 1);
            if (await this.speak(who, false)) return;
        }
    }

    /** 說一句；有說出來才回 true */
    private async speak(index: number, tapped: boolean): Promise<boolean> {
        const who = this.people.person(index);
        if (!who) return false;
        const epoch = this.epoch;
        const { slotSeq, slot } = this.host.clock();
        const text = await this.lines.line(
            { id: String(index), occupation: who.occupation, seed: index * 5 + 2 },
            tapped ? tapLineKind(this.taps.get(index) ?? 0) : 'idle',
            passerbyMood(index, slotSeq, slot),
        );
        if (!text || epoch !== this.epoch || !this.people.isShown(index)) return false;
        const own = this.bubbles.find((e) => e.speaker === index);
        if (!tapped && (own || this.host.paused())) return false;
        // 同一人沿用自己的泡泡；滿了時，點出來的話頂掉自己冒的、或快說完的那個
        const b = own ?? this.bubbles.find((e) => e.speaker < 0)
            ?? (tapped ? this.bubbles.slice().sort((p, q) => Number(p.tapped) - Number(q.tapped) || p.left - q.left)[0] : undefined);
        if (!b) return false;
        const font = this.host.portrait() ? this.cfg.fontPx.portrait : this.cfg.fontPx.landscape;
        const size = bubbleSize(text, font, this.host.view().w);
        const rect = placeBubble(this.people.rectOf(index), size, this.host.view(), this.blockers(b, index, tapped));
        if (!rect) return false;
        if (b.speaker >= 0) this.hide(b);
        if (tapped) this.taps.set(index, (this.taps.get(index) ?? 0) + 1);
        b.speaker = index;
        b.tapped = tapped;
        b.left = bubbleSeconds(this.cfg, text);
        b.label.string = text;
        b.label.fontSize = font;
        b.label.lineHeight = size.lineHeight;
        b.label.node.getComponent(UITransform)!.setContentSize(size.w - size.pad * 2, size.h - size.pad * 2);
        this.people.setTalking(index, true);
        this.show(b, rect, size.pad);
        return true;
    }

    private blockers(self: Bubble, speaker: number, tapped: boolean): TalkRect[] {
        const out = this.host.avoid();
        for (const b of this.bubbles) {
            if (b !== self && b.speaker >= 0 && b.rect) out.push(b.rect);
        }
        // 自己冒的話也別蓋住其他路人；玩家點的就先讓他聽到
        if (!tapped) for (const i of this.people.shownIndexes()) if (i !== speaker) out.push(this.people.rectOf(i));
        return out;
    }

    /** 武將走過來或玩家滑街，擋到了就收起 */
    private dropBlocked(): void {
        const view = this.host.view();
        for (const b of this.bubbles) {
            const r = b.rect;
            if (b.speaker < 0 || !r) continue;
            const inside = r.x >= view.x && r.y >= view.y && r.x + r.w <= view.x + view.w && r.y + r.h <= view.y + view.h;
            const blockers = this.blockers(b, b.speaker, b.tapped);
            if (!inside || isCovered(this.people.rectOf(b.speaker), blockers) || blockers.some((a) => rectsOverlap(a, r))) this.hide(b);
        }
    }

    private show(b: Bubble, rect: TalkRect, pad: number): void {
        b.rect = rect;
        b.node.active = true;
        const who = this.people.rectOf(b.speaker);
        const cx = rect.x + rect.w / 2;
        b.node.setPosition(cx, rect.y + rect.h / 2, 0);
        const g = b.gfx;
        g.clear();
        g.fillColor = new Color(255, 250, 236, 245);
        g.strokeColor = new Color(150, 112, 62, 255);
        g.lineWidth = 2;
        g.roundRect(-rect.w / 2, -rect.h / 2, rect.w, rect.h, pad);
        g.fill();
        g.stroke();
        // 尾巴：短短一角指到頭頂
        const t = pad;
        const edge = rect.w / 2 - t * 2;
        const tx = Math.max(-edge, Math.min(edge, who.x + who.w / 2 - cx));
        g.moveTo(tx - t * 0.6, -rect.h / 2 + 2);
        g.lineTo(who.x + who.w / 2 - cx, who.y + who.h - (rect.y + rect.h / 2));
        g.lineTo(tx + t * 0.6, -rect.h / 2 + 2);
        g.close();
        g.fill();
    }

    private hide(b: Bubble): void {
        this.people.setTalking(b.speaker, false);
        b.speaker = -1;
        b.rect = null;
        b.node.active = false;
    }
}
