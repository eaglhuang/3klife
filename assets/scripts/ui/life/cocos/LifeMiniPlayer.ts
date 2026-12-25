/**
 * LifeMiniPlayer — 小互動演出：三拍（位移、左右翻面、彈跳、縮放）＋圖示泡泡，點泡泡停住出三選一。
 * 零台詞；不給獎勵、不改好感、不記事、不存檔。
 */
import { EventTouch, Graphics, Node } from 'cc';
import type { CityEmote } from '../LifeCityQHeadModel';
import { layoutLordChoice } from '../LifeLordStepIn';
import { MINI_ASK_SEC, MINI_BEAT_SEC, MINI_REACT_SEC, poseAt, REST_POSE } from '../LifeMiniModel';
import type { MiniBeat, MiniChoice, MiniPose } from '../LifeMiniModel';
import { paintCityEmote } from './LifeCityEmoteArt';
import { bubbleCap, paintBubble } from './LifeHeadBubble';
import { LIFE_LORD_LINES_ZH } from './LifeLordLinesZh';
import { hexToColor, makeLabel, newUiNode, placeBox } from './LifeUiKit';

/** 場上一位演員：街上與店內各自實作 */
export interface MiniStageActor {
    /** 泡泡掛在哪個節點、底邊離節點原點多高、泡泡邊長 */
    bubbleAt(): { node: Node; topY: number; size: number } | null;
    /** facing＝面向對方的左右；pose 為 null 代表復原 */
    pose(pose: MiniPose | null, facing: 1 | -1): void;
}

export interface MiniPanelHost {
    parent: Node; w: number; h: number; avoid: { x: number; y: number; w: number; h: number }[];
    tr: (key: string, zh: string) => string;
}

export interface MiniPlayerOpts {
    a: MiniStageActor;
    /** 單人演出不帶 b */
    b?: MiniStageActor;
    /** a 面向 b 的方向 */
    facingA: 1 | -1;
    beats: readonly MiniBeat[];
    /** 沒有三選一的演出（打工、天氣）不帶 */
    reactions?: Readonly<Record<MiniChoice, MiniBeat>>;
    reduceMotion: boolean;
    panel: () => MiniPanelHost | null;
    /** 一拍幾秒；沒給用 MINI_BEAT_SEC */
    beatSec?: number;
}

const BUBBLE_NAME = 'LifeMiniBubble';
const FILL = hexToColor('FFF8E7');
const EDGE = hexToColor('C8B48A');
const INK = hexToColor('3A2E1F');
const CHOICES: readonly { id: MiniChoice; key: string; emote: CityEmote; fill: string }[] = [
    { id: 'greet', key: 'life.street.popup.greet', emote: 'heart', fill: 'F3D6C9' },
    { id: 'cheer', key: 'life.peek.cheer', emote: 'exclaim', fill: 'E6EEF5' },
    { id: 'ignore', key: 'life.peek.ignore', emote: 'sweat', fill: 'F7E7B5' },
];
/** 最後一拍做完再停一下 */
const TAIL_SEC = 0.8;

export class LifeMiniPlayer {
    private phase: 'play' | 'ask' | 'react' | 'done' = 'play';
    private t = 0;
    private shownBeat = -1;
    private beats: readonly MiniBeat[];
    private panel: Node | null = null;
    private bubbles: Node[] = [];
    private readonly weak = bubbleCap() < 2;

    public constructor(private readonly o: MiniPlayerOpts) {
        this.beats = o.beats;
    }

    public get done(): boolean { return this.phase === 'done'; }

    public tick(dt: number): void {
        if (this.phase === 'done') return;
        this.t += Math.max(0, Math.min(dt, 0.1));
        if (this.phase === 'ask') {
            if (this.t >= MINI_ASK_SEC) { this.choose('ignore'); return; }
            this.applyPose(this.beats.length - 1, 1);
            return;
        }
        if (this.phase === 'react') {
            this.applyPose(this.beats.length - 1, this.t / MINI_REACT_SEC);
            if (this.t >= MINI_REACT_SEC + TAIL_SEC) this.stop();
            return;
        }
        const beatSec = this.o.beatSec ?? MINI_BEAT_SEC;
        const index = Math.min(this.beats.length - 1, Math.floor(this.t / beatSec));
        if (index !== this.shownBeat && index >= 0) { this.shownBeat = index; this.icons(this.beats[index]); }
        this.applyPose(index, this.t / beatSec - index);
        if (this.t >= this.beats.length * beatSec + TAIL_SEC) this.stop();
    }

    /** 點泡泡：停住，跳出三選一；沒有版面就照常演完 */
    public ask(): boolean {
        if (this.phase !== 'play' || !this.o.reactions) return false;
        const host = this.o.panel();
        const lay = host ? layoutLordChoice(host.w, host.h, host.avoid) : null;
        if (!host || !lay || !lay.fits) return false;
        // 停在目前這一拍
        this.beats = this.beats.slice(0, this.shownBeat + 1);
        this.phase = 'ask';
        this.t = 0;
        const root = newUiNode('LifeMiniChoice', host.parent);
        this.panel = root;
        for (let i = 0; i < CHOICES.length && i < lay.buttons.length; i++) {
            const c = CHOICES[i];
            const r = lay.buttons[i];
            const btn = newUiNode(`LifeMiniBtn_${c.id}`, root);
            placeBox(btn, r.x, r.y, r.w, r.h);
            const g = btn.addComponent(Graphics);
            g.fillColor = hexToColor(c.fill);
            g.strokeColor = EDGE;
            g.lineWidth = 2;
            g.roundRect(0, 0, r.w, r.h, r.h * 0.18);
            g.fill();
            g.stroke();
            const textH = lay.font * 1.25;
            const size = r.h - textH - 4;
            const icon = newUiNode('Icon', btn);
            icon.setPosition(r.w / 2, textH + size / 2, 0);
            paintCityEmote(icon.addComponent(Graphics), c.emote, size * 0.4);
            const lb = makeLabel(btn, 'Text', lay.font, INK);
            placeBox(lb.node, 0, 0, r.w, textH);
            lb.string = host.tr(c.key, LIFE_LORD_LINES_ZH[c.key] ?? '');
            btn.on(Node.EventType.TOUCH_START, (e: EventTouch) => { e.propagationStopped = true; });
            btn.on(Node.EventType.TOUCH_END, (e: EventTouch) => { e.propagationStopped = true; this.choose(c.id); });
        }
        return true;
    }

    public choose(choice: MiniChoice): void {
        if (this.phase !== 'ask' || !this.o.reactions) return;
        this.closePanel();
        const reaction = this.o.reactions[choice];
        this.beats = this.beats.concat([reaction]);
        this.phase = 'react';
        this.t = 0;
        this.icons(reaction);
    }

    public stop(): void {
        if (this.phase === 'done') return;
        this.phase = 'done';
        this.closePanel();
        this.clearBubbles();
        this.o.a.pose(null, this.o.facingA);
        this.o.b?.pose(null, this.o.facingA === 1 ? -1 : 1);
    }

    private applyPose(index: number, t: number): void {
        const facingB: 1 | -1 = this.o.facingA === 1 ? -1 : 1;
        const of = (side: 'a' | 'b'): MiniPose => {
            if (this.o.reduceMotion || index < 0) return REST_POSE;
            const p = poseAt(this.beats, side, index, t);
            return this.weak ? { ...p, sx: 1, sy: 1 } : p;
        };
        this.o.a.pose(of('a'), this.o.facingA);
        this.o.b?.pose(of('b'), facingB);
    }

    private icons(beat: MiniBeat): void {
        this.clearBubbles();
        const list: [MiniStageActor, string][] = [[this.o.a, beat.ia]];
        if (this.o.b) list.push([this.o.b, beat.ib]);
        list.slice(0, bubbleCap()).forEach(([actor, emote]) => {
            const at = actor.bubbleAt();
            if (!at || !emote) return;
            const box = paintBubble(at.node, BUBBLE_NAME, at.size, at.size, at.topY, FILL, EDGE);
            const icon = newUiNode('Emote', box);
            icon.setPosition(at.size / 2, at.size / 2, 0);
            paintCityEmote(icon.addComponent(Graphics), emote as CityEmote, at.size * 0.34);
            // 不能點的演出不收觸控，讓底下照常滑街、抓人
            if (this.o.reactions) {
                box.on?.(Node.EventType.TOUCH_START, (e: EventTouch) => { e.propagationStopped = true; });
                box.on?.(Node.EventType.TOUCH_END, (e: EventTouch) => { e.propagationStopped = true; this.ask(); });
            }
            this.bubbles.push(box);
        });
    }

    private clearBubbles(): void {
        this.bubbles.forEach((b) => { if (b.isValid) b.destroy(); });
        this.bubbles = [];
    }

    private closePanel(): void {
        if (this.panel && this.panel.isValid) this.panel.destroy();
        this.panel = null;
    }
}
