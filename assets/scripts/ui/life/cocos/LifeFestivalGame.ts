/**
 * LifeFestivalGame — 節慶入口鈕、三選一大按鈕、花瓣線索與反應演出
 */
import { EventTouch, Graphics, Node } from 'cc';
import type { LifeFestivalId, FestivalArt } from '../LifeFestival';
import { FESTIVAL_ASK_SEC, FESTIVAL_REACT_SEC, festivalButtons, festivalOutcome, festivalRound, petalAt } from '../LifeFestivalPlay';
import type { FestivalRound } from '../LifeFestivalPlay';
import { paintCityEmote } from './LifeCityEmoteArt';
import type { LifeFestivalDecor } from './LifeFestivalDecor';
import { LifeMiniPlayer } from './LifeMiniPlayer';
import type { MiniStageActor } from './LifeMiniPlayer';
import { hexToColor, newUiNode, placeBox } from './LifeUiKit';

export interface FestivalGameHost {
    parent: Node; w: number; h: number;
    /** 按鈕列底邊（讓開下方功能鈕） */
    bottom: number;
    /** 此刻有空可演反應的人 */
    cast: () => { id: string; stage: MiniStageActor }[];
    reduceMotion: boolean;
}

const ICON: Readonly<Record<LifeFestivalId, FestivalArt>> = { fest_sp_1: 'lantern', fest_sp_2: 'flag', fest_sp_3: 'stall' };
const FILL = hexToColor('FFF8E7');
const EDGE = hexToColor('C8B48A');
const PETAL = hexToColor('F4A9C0');
const INK = hexToColor('3A2E1F');
const PETALS = 9;
const PETAL_CYCLE_SEC = 1.6;

export class LifeFestivalGame {
    private entry: Node | null = null;
    private entryKey = '';
    private panel: Node | null = null;
    private petals: Graphics | null = null;
    private round: FestivalRound | null = null;
    private t = 0;
    private played = 0;
    private misses = 0;
    private host: FestivalGameHost | null = null;
    private held: { id: string; stage: MiniStageActor }[] = [];
    private players: LifeMiniPlayer[] = [];

    public constructor(private readonly art: LifeFestivalDecor) {}

    public get busy(): boolean { return this.round !== null || this.players.length > 0; }

    public holds(id: string): boolean { return this.held.some((c) => c.id === id); }

    /** 回傳本次放開的人（呼叫端讓他們接回原本動作） */
    public stop(): string[] {
        this.players.forEach((p) => p.stop());
        this.players = [];
        this.round = null;
        this.petals = null;
        if (this.panel?.isValid) this.panel.destroy();
        this.panel = null;
        const ids = this.held.map((c) => c.id);
        this.held = [];
        return ids;
    }

    /** id 為 null＝不顯示（沒節慶、不在大街、畫面被佔住）；回傳本幀放開的人 */
    public tick(dt: number, id: LifeFestivalId | null, gameYear: number, host: () => FestivalGameHost): string[] {
        if (!id) {
            this.showEntry(null, gameYear, host);
            return this.busy ? this.stop() : [];
        }
        if (this.players.length > 0) {
            this.players.forEach((p) => p.tick(dt));
            if (this.players.every((p) => p.done)) return this.stop();
            return [];
        }
        if (this.round) {
            this.t += dt;
            this.paintPetals();
            return this.t >= FESTIVAL_ASK_SEC ? this.stop() : [];
        }
        this.showEntry(id, gameYear, host);
        return [];
    }

    private showEntry(id: LifeFestivalId | null, gameYear: number, host: () => FestivalGameHost): void {
        const h = id ? host() : null;
        const show = !!h && h.cast().length > 0;
        const key = show ? `${id}|${h!.w}|${h!.h}|${h!.bottom}` : '';
        if (key === this.entryKey) return;
        this.entryKey = key;
        if (this.entry?.isValid) this.entry.destroy();
        this.entry = null;
        if (!show) return;
        const size = Math.min(h!.w, h!.h) * 0.16;
        const btn = this.button(h!.parent, 'LifeFestivalEntry', { x: h!.w / 2 - size * 1.1, y: h!.bottom + size * 1.3, w: size, h: size },
            () => this.open(id!, gameYear, host()));
        const icon = newUiNode('Icon', btn);
        icon.setPosition(size / 2, size * 0.1, 0);
        this.art.paint(icon, ICON[id!], size * 0.8, size * 0.8);
        this.entry = btn;
    }

    private open(id: LifeFestivalId, gameYear: number, host: FestivalGameHost): void {
        if (this.busy) return;
        const cast = host.cast();
        if (cast.length === 0) return;
        this.host = host;
        this.held = cast;
        this.round = festivalRound(id, gameYear, this.played++, Math.random);
        this.t = 0;
        if (this.entry?.isValid) this.entry.destroy();
        this.entry = null;
        this.entryKey = '';
        const root = newUiNode('LifeFestivalChoice', host.parent);
        this.panel = root;
        const rects = festivalButtons(host.w, host.h, host.bottom);
        rects.forEach((r, i) => {
            const btn = this.button(root, `LifeFestivalBtn${i}`, r, () => this.choose(i));
            const icon = newUiNode('Icon', btn);
            icon.setPosition(r.w / 2, r.h / 2, 0);
            const g = icon.addComponent(Graphics);
            if (id === 'fest_sp_2') this.arrow(g, i, r.w * 0.3);
            else paintCityEmote(g, this.round!.options[i], r.w * 0.34);
        });
        const top = rects[0].y + rects[0].h;
        const size = rects[0].w * 0.6;
        this.round.clue.forEach((emote, i) => {
            const card = newUiNode('Clue', root);
            placeBox(card, (i - this.round!.clue.length / 2) * size * 1.1, top + size * 0.3, size, size);
            this.plate(card.addComponent(Graphics), size, size);
            const icon = newUiNode('Icon', card);
            icon.setPosition(size / 2, size / 2, 0);
            paintCityEmote(icon.addComponent(Graphics), emote, size * 0.34);
        });
        if (id === 'fest_sp_2') {
            const petals = newUiNode('Petals', root);
            petals.setPosition(0, top + rects[0].h * 0.5, 0);
            this.petals = petals.addComponent(Graphics);
            this.paintPetals();
        }
    }

    private choose(choice: number): void {
        const round = this.round;
        const host = this.host;
        if (!round || !host) return;
        const out = festivalOutcome(round, choice, this.misses);
        if (round.answer >= 0 && choice !== round.answer) this.misses++;
        this.round = null;
        this.petals = null;
        if (this.panel?.isValid) this.panel.destroy();
        this.panel = null;
        this.held = out.everyone ? this.held : this.held.slice(0, 1);
        this.players = this.held.map((c) => new LifeMiniPlayer({
            a: c.stage, facingA: 1, beats: out.beats, reduceMotion: host.reduceMotion, panel: () => null,
        }));
    }

    /** 花瓣朝答案方向飄；減少動態時畫成一道由小到大的花瓣軌跡 */
    private paintPetals(): void {
        const g = this.petals;
        const host = this.host;
        if (!g || !host || !this.round) return;
        const span = Math.min(host.w, host.h) * 0.3;
        g.clear();
        g.fillColor = PETAL;
        for (let i = 0; i < PETALS; i++) {
            const phase = i / PETALS;
            const t = host.reduceMotion ? phase : (this.t / PETAL_CYCLE_SEC + phase) % 1;
            const p = petalAt(this.round.answer, t, i);
            const r = span * (0.025 + 0.035 * t);
            g.ellipse(p.x * span, p.y * span, r * 1.4, r);
            g.fill();
        }
    }

    private arrow(g: Graphics, direction: number, s: number): void {
        const [dx, dy] = direction === 0 ? [-1, 0] : direction === 1 ? [0, 1] : [1, 0];
        g.strokeColor = INK;
        g.lineWidth = s * 0.25;
        g.moveTo(-dx * s, -dy * s);
        g.lineTo(dx * s, dy * s);
        g.moveTo(dx * s - (dx + dy) * s * 0.6, dy * s - (dy + dx) * s * 0.6);
        g.lineTo(dx * s, dy * s);
        g.lineTo(dx * s - (dx - dy) * s * 0.6, dy * s - (dy - dx) * s * 0.6);
        g.stroke();
    }

    private plate(g: Graphics, w: number, h: number): void {
        g.fillColor = FILL;
        g.strokeColor = EDGE;
        g.lineWidth = 3;
        g.roundRect(0, 0, w, h, h * 0.18);
        g.fill();
        g.stroke();
    }

    private button(parent: Node, name: string, r: { x: number; y: number; w: number; h: number }, onTap: () => void): Node {
        const btn = newUiNode(name, parent);
        placeBox(btn, r.x, r.y, r.w, r.h);
        this.plate(btn.addComponent(Graphics), r.w, r.h);
        btn.on(Node.EventType.TOUCH_START, (e: EventTouch) => { e.propagationStopped = true; });
        btn.on(Node.EventType.TOUCH_END, (e: EventTouch) => { e.propagationStopped = true; onTap(); });
        return btn;
    }
}
