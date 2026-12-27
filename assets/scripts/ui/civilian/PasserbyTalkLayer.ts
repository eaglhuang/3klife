// @spec-source → 市井大街路人說話（PROG-2-12457）
/**
 * PasserbyTalkLayer — 路人泡泡：點一下說一句，走動時偶爾自己冒一句
 *
 *  - 泡泡節點只建 maxBubbles 個輪用；說話的人先停下腳步，說完再走；
 *  - 泡泡排在武將層底下，並避開武將、招牌與按鈕；自己冒的話找不到空位就不說；
 *  - 台詞由 PasserbyLineService 按職業載入，setOnStreet(false) 或 dispose 時釋放。
 */
import { Color, Graphics, Label, Layers, Node, UITransform } from 'cc';
import type { PasserbyLineService } from '../../core/dialogue/PasserbyLineService';
import type { CivilianStreetLayer } from './CivilianStreetLayer';
import { bubbleSeconds, bubbleSize, passerbyMood, passerbyOccupation, placeBubble, rectsOverlap, tapLineKind } from './PasserbyTalkModel';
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
    size: BubbleSize;
    rect: TalkRect | null;
    /** 選單開著時被收起（關選單再露出） */
    hidden: boolean;
}

export class PasserbyTalkLayer {
    private readonly bubbles: Bubble[] = [];
    private readonly taps = new Map<number, number>();
    private onStreet = false;
    /** 選單開著：不自己冒話 */
    private muted = false;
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
        private readonly occupationOf: (index: number) => string = (i) => passerbyOccupation(cfg, i),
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
            this.bubbles.push({ node, gfx, label, speaker: -1, left: 0, tapped: false, size: { w: 0, h: 0, pad: 0, lineHeight: 0 }, rect: null, hidden: false });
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
        const n = this.taps.get(index) ?? 0;
        this.taps.set(index, n + 1);
        void this.speak(index, true, n);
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
            this.reseat();
        }
        if (this.host.paused() || this.muted) return;
        this.wait -= dt;
        if (this.wait > 0) return;
        const [min, max] = this.cfg.chatterSec;
        this.wait = min + Math.random() * (max - min);
        this.chatter();
    }

    /** 選單開著：收起 near 為真的泡泡（節點），期間不冒新話；關掉時露出收起的泡泡 */
    public setMuted(on: boolean, near: (node: Node) => boolean = () => true): void {
        this.muted = on;
        for (const b of this.bubbles) {
            if (!on) b.hidden = false;
            else if (b.speaker >= 0 && near(b.node)) b.hidden = true;
            b.node.active = !!b.rect && !b.hidden;
        }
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

    private chatter(): void {
        if (this.bubbles.every((b) => b.speaker >= 0)) return;
        const view = this.host.view();
        const pool = this.people.shownIndexes().filter((i) => {
            const r = this.people.rectOf(i);
            return r.x >= view.x && r.x + r.w <= view.x + view.w && !this.people.isBusy(i) && !this.bubbles.some((b) => b.speaker === i);
        });
        if (pool.length) void this.speak(pool[Math.floor(Math.random() * pool.length)], false, 0);
    }

    private async speak(index: number, tapped: boolean, tapCount: number): Promise<void> {
        const epoch = this.epoch;
        const { slotSeq, slot } = this.host.clock();
        const text = await this.lines.line(
            { id: String(index), occupation: this.occupationOf(index), seed: index * 5 + 2 },
            tapped ? tapLineKind(tapCount) : 'idle',
            passerbyMood(index, slotSeq, slot),
        );
        if (!text || epoch !== this.epoch || !this.people.isShown(index)) return;
        const own = this.bubbles.find((e) => e.speaker === index);
        if (!tapped && (own || this.muted || this.host.paused())) return;
        // 同一人沿用自己的泡泡；滿了時，點出來的話頂掉自己冒的、或快說完的那個
        const b = own ?? this.bubbles.find((e) => e.speaker < 0)
            ?? (tapped ? this.bubbles.slice().sort((p, q) => Number(p.tapped) - Number(q.tapped) || p.left - q.left)[0] : undefined);
        if (!b) return;
        const font = this.host.portrait() ? this.cfg.fontPx.portrait : this.cfg.fontPx.landscape;
        const size = bubbleSize(text, font, this.host.view().w);
        if (b.speaker >= 0) this.hide(b);
        const rect = this.findSpot(b, index, size);
        if (!rect && !tapped) return;
        b.speaker = index;
        b.tapped = tapped;
        b.size = size;
        b.left = bubbleSeconds(this.cfg, text);
        b.label.string = text;
        b.label.fontSize = font;
        b.label.lineHeight = size.lineHeight;
        b.label.node.getComponent(UITransform)!.setContentSize(size.w - size.pad * 2, size.h - size.pad * 2);
        this.people.setTalking(index, true);
        this.show(b, rect);
    }

    private blockers(self: Bubble, speaker = self.speaker): TalkRect[] {
        const out = this.host.avoid();
        // 同層其他人的臉（含腳下名字）也不蓋
        for (const i of this.people.shownIndexes()) {
            if (i === speaker) continue;
            const r = this.people.rectOf(i);
            out.push({ x: r.x, y: r.y - r.h * 0.2, w: r.w, h: r.h * 1.2 });
        }
        for (const b of this.bubbles) {
            if (b.speaker < 0 || b === self) continue;
            if (b.rect) out.push(b.rect);
            out.push(this.people.rectOf(b.speaker)); // 別蓋住另一個正在說話的人
        }
        return out;
    }

    private findSpot(self: Bubble, index: number, size: BubbleSize): TalkRect | null {
        const blockers = this.blockers(self, index);
        for (const k of [1, 0.85, 0.72]) {
            const rect = placeBubble(this.people.rectOf(index), { w: size.w * k, h: size.h * k }, this.host.view(), blockers);
            if (rect) return rect;
        }
        return null;
    }

    /** 武將走過來或玩家滑街：換位置。自己冒的話沒位置就收掉；點出來的先藏著，有空位再出現 */
    private reseat(): void {
        for (const b of this.bubbles) {
            if (b.speaker < 0) continue;
            const view = this.host.view();
            const r = b.rect;
            const ok = !!r && r.x >= view.x && r.y >= view.y && r.x + r.w <= view.x + view.w && r.y + r.h <= view.y + view.h
                && !this.blockers(b).some((a) => rectsOverlap(a, r));
            if (ok) continue;
            const next = this.findSpot(b, b.speaker, b.size);
            if (!next && !b.tapped) this.hide(b);
            else this.show(b, next);
        }
    }

    private show(b: Bubble, rect: TalkRect | null): void {
        b.rect = rect;
        b.node.active = !!rect && !b.hidden;
        if (!rect) return;
        const who = this.people.rectOf(b.speaker);
        const cx = rect.x + rect.w / 2;
        b.node.setPosition(cx, rect.y + rect.h / 2, 0);
        const scale = rect.w / b.size.w;
        b.node.setScale(scale, scale, 1);
        const w = b.size.w;
        const h = b.size.h;
        const g = b.gfx;
        g.clear();
        g.fillColor = new Color(255, 250, 236, 245);
        g.strokeColor = new Color(150, 112, 62, 255);
        g.lineWidth = 2;
        g.roundRect(-w / 2, -h / 2, w, h, b.size.pad);
        g.fill();
        g.stroke();
        // 尾巴：指到說話的人（在頭上往下指，換到腳下往上指）
        const t = b.size.pad;
        const edge = w / 2 - t * 2;
        const under = rect.y < who.y;
        const dx = (who.x + who.w / 2 - cx) / scale;
        const tx = Math.max(-edge, Math.min(edge, dx));
        const base = under ? h / 2 - 2 : -h / 2 + 2;
        g.moveTo(tx - t * 0.6, base);
        g.lineTo(dx, ((under ? who.y : who.y + who.h) - (rect.y + rect.h / 2)) / scale);
        g.lineTo(tx + t * 0.6, base);
        g.close();
        g.fill();
    }

    private hide(b: Bubble): void {
        this.people.setTalking(b.speaker, false);
        b.speaker = -1;
        b.rect = null;
        b.hidden = false;
        b.node.active = false;
    }
}
