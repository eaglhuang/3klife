/**
 * LifeFestivalGame — 節慶入口鈕、三選一大按鈕、花瓣線索與反應演出
 */
import { EventTouch, Graphics, Node } from 'cc';
import { services } from '../../../core/managers/ServiceLoader';
import type { LifeFestivalId, FestivalArt } from '../LifeFestival';
import { MaterialPlate } from '../../components/MaterialPlate';
import { FESTIVAL_ASK_SEC, FESTIVAL_REACT_SEC, FESTIVAL_RESULT_SEC, FESTIVAL_WHY_SEC, festivalButtons, festivalEntryRect, festivalOutcome, festivalStageCenter, festivalRound, festivalWhyRect, petalAt } from '../LifeFestivalPlay';
import type { FestivalRound, RiddleText } from '../LifeFestivalPlay';
import { paintCityEmote } from './LifeCityEmoteArt';
import type { LifeFestivalDecor } from './LifeFestivalDecor';
import { LifeMiniPlayer } from './LifeMiniPlayer';
import type { MiniStageActor } from './LifeMiniPlayer';
import { fitLabel, hexToColor, makeButtonLabel, makeLabel, newUiNode, placeBox } from './LifeUiKit';

export interface FestivalGameHost {
    parent: Node; w: number; h: number;
    /** 按鈕列底邊（讓開下方功能鈕） */
    bottom: number;
    /** 信封鈕目前的位置（沒顯示給 null） */
    mail: { x: number; y: number; w: number; h: number } | null;
    /** 此刻有空可演反應的人 */
    cast: () => { id: string; stage: MiniStageActor }[];
    reduceMotion: boolean;
}

const ICON: Readonly<Record<LifeFestivalId, FestivalArt>> = { fest_sp_1: 'lantern', fest_sp_2: 'flag', fest_sp_3: 'stall' };
/** 入口鈕下方的兩字名稱 */
const ENTRY_NAME: Readonly<Record<LifeFestivalId, RiddleText>> = {
    fest_sp_1: { key: 'life.fest.entry.fest_sp_1', zh: '燈謎' },
    fest_sp_2: { key: 'life.fest.entry.fest_sp_2', zh: '踏青' },
    fest_sp_3: { key: 'life.fest.entry.fest_sp_3', zh: '春耕' },
};
const FILL = hexToColor('FFF8E7');
const EDGE = hexToColor('C8B48A');
const PETAL = hexToColor('F4A9C0');
const INK = hexToColor('3A2E1F');
const RIGHT = hexToColor('2E9E5B');
const WRONG = hexToColor('D4483B');
const PETALS = 9;
const PETAL_CYCLE_SEC = 1.6;

/** 圖示彈出：0.25 秒由小放大 */
const markScale = (t: number): number => Math.min(1, 0.4 + t * 2.4);
/** 語系檔還沒收這個鍵時用題庫中文 */
const riddleText = (line: RiddleText): string => {
    const s = services().i18n.t(line.key);
    return s === line.key ? line.zh : s;
};

export class LifeFestivalGame {
    private entry: Node | null = null;
    private entryKey = '';
    private panel: Node | null = null;
    private mark: Node | null = null;
    private petals: Graphics | null = null;
    private round: FestivalRound | null = null;
    private t = 0;
    private played = 0;
    private misses = 0;
    /** 上一題燈謎（只記在這次執行） */
    private lastRiddle = '';
    private resultSec = FESTIVAL_RESULT_SEC;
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
        this.mark = null;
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
            this.t += dt;
            this.mark?.setScale(markScale(this.t), markScale(this.t), 1);
            if (this.t >= this.resultSec && this.players.every((p) => p.done)) return this.stop();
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
        const key = show ? `${id}|${h!.w}|${h!.h}|${h!.bottom}|${h!.mail?.y}|${h!.mail?.h}` : '';
        if (key === this.entryKey) return;
        this.entryKey = key;
        if (this.entry?.isValid) this.entry.destroy();
        this.entry = null;
        if (!show) return;
        const rect = festivalEntryRect(h!.w, h!.h, h!.bottom, h!.mail);
        const size = rect.w;
        const btn = this.button(h!.parent, 'LifeFestivalEntry', rect,
            () => this.open(id!, gameYear, host()));
        const icon = newUiNode('Icon', btn);
        icon.setPosition(size / 2, size * 0.34, 0);
        this.art.paint(icon, ICON[id!], size * 0.56, size * 0.56);
        makeButtonLabel(btn, INK, riddleText(ENTRY_NAME[id!]), size, size * 0.38, 16, size * 0.06);
        this.entry = btn;
        this.entryBox = rect;
        MaterialPlate.attach(btn, { material: 'porcelain', kind: 'square', keep: ['Icon', 'Text'] });
    }

    private entryBox: { x: number; y: number; w: number; h: number } | null = null;

    /** 入口鈕現在佔的位置（畫面中心為原點）；沒掛回 null */
    public entryRect(): { x: number; y: number; w: number; h: number } | null {
        return this.entry?.isValid ? this.entryBox : null;
    }

    private open(id: LifeFestivalId, gameYear: number, host: FestivalGameHost): void {
        if (this.busy) return;
        const cast = host.cast();
        if (cast.length === 0) return;
        this.host = host;
        this.held = cast;
        this.round = festivalRound(id, gameYear, this.played++, Math.random, this.lastRiddle);
        this.lastRiddle = this.round.riddle?.id ?? this.lastRiddle;
        this.t = 0;
        if (this.entry?.isValid) this.entry.destroy();
        this.entry = null;
        this.entryKey = '';
        const root = newUiNode('LifeFestivalChoice', host.parent);
        this.panel = root;
        const rects = festivalButtons(host.w, host.h, host.bottom);
        rects.forEach((r, i) => {
            const btn = this.button(root, `LifeFestivalBtn${i}`, r, () => this.choose(i));
            const riddle = this.round!.riddle;
            if (riddle) {
                makeButtonLabel(btn, INK, riddleText(riddle.options[i]), r.w, r.h, 16, r.w * 0.06).enableWrapText = true;
                return;
            }
            const icon = newUiNode('Icon', btn);
            icon.setPosition(r.w / 2, r.h / 2, 0);
            const g = icon.addComponent(Graphics);
            if (id === 'fest_sp_2') this.arrow(g, i, r.w * 0.3);
            else paintCityEmote(g, this.round!.options[i], r.w * 0.34);
        });
        const center = festivalStageCenter(host.h);
        const size = rects[0].w * 0.9;
        this.round.clue.forEach((emote, i) => {
            const card = newUiNode('Clue', root);
            placeBox(card, (i - this.round!.clue.length / 2) * size * 1.1 + size * 0.05, center.y - size / 2, size, size);
            this.plate(card.addComponent(Graphics), size, size);
            const icon = newUiNode('Icon', card);
            icon.setPosition(size / 2, size / 2, 0);
            paintCityEmote(icon.addComponent(Graphics), emote, size * 0.34);
        });
        const art = this.round.riddle?.art ?? [];
        art.forEach((a, i) => {
            const card = newUiNode('Clue', root);
            placeBox(card, (i - art.length / 2) * size * 1.1 + size * 0.05, center.y - size / 2, size, size);
            this.plate(card.addComponent(Graphics), size, size);
            const side = size * 0.9 / Math.sqrt(a.copies);
            for (let n = 0; n < a.copies; n++) {
                const icon = newUiNode('Icon', card);
                icon.setPosition(size * (n + 0.5) / a.copies, (size - side) / 2, 0);
                this.art.paintPath(icon, a.path, side, side);
            }
        });
        if (id === 'fest_sp_2') {
            const petals = newUiNode('Petals', root);
            petals.setPosition(center.x, center.y, 0);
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
        this.t = 0;
        this.showMark(round, choice, host);
        this.resultSec = round.riddle ? FESTIVAL_WHY_SEC : FESTIVAL_RESULT_SEC;
        if (round.riddle) this.showWhy(round.riddle.why, host);
        this.held = out.everyone ? this.held : this.held.slice(0, 1);
        this.players = this.held.map((c) => new LifeMiniPlayer({
            a: c.stage, facingA: 1, beats: out.beats, reduceMotion: host.reduceMotion, panel: () => null,
        }));
    }

    /** 置中大圖示：猜對打勾、猜錯打叉；逛攤沒有對錯，放大所選的圖示 */
    private showMark(round: FestivalRound, choice: number, host: FestivalGameHost): void {
        const root = newUiNode('LifeFestivalResult', host.parent);
        this.panel = root;
        const mark = newUiNode('Mark', root);
        const center = festivalStageCenter(host.h);
        mark.setPosition(center.x, center.y, 0);
        const g = mark.addComponent(Graphics);
        const s = Math.min(host.w, host.h) * 0.17;
        if (round.answer < 0) paintCityEmote(g, round.options[choice], s);
        else {
            const right = choice === round.answer;
            const lines = right ? [[-1, 0, -0.3, -0.7, 1, 0.7]] : [[-0.8, -0.8, 0.8, 0.8], [-0.8, 0.8, 0.8, -0.8]];
            // 白邊墊底再上色，壓在街景上也看得清楚
            for (const [color, width] of [[FILL, 0.5], [right ? RIGHT : WRONG, 0.3]] as const) {
                g.strokeColor = color;
                g.lineWidth = s * width;
                for (const p of lines) {
                    g.moveTo(p[0] * s, p[1] * s);
                    for (let i = 2; i < p.length; i += 2) g.lineTo(p[i] * s, p[i + 1] * s);
                    g.stroke();
                }
            }
        }
        this.mark = mark;
        if (!host.reduceMotion) mark.setScale(markScale(0), markScale(0), 1);
    }

    /** 解釋卡掛在結果層，跟著大圖示一起收 */
    private showWhy(why: RiddleText, host: FestivalGameHost): void {
        const r = festivalWhyRect(host.w, host.h, host.bottom);
        const card = newUiNode('Why', this.panel!);
        placeBox(card, r.x, r.y, r.w, r.h);
        this.plate(card.addComponent(Graphics), r.w, r.h);
        const font = Math.round(Math.min(host.w, host.h) * 0.045);
        const label = makeLabel(card, 'Text', font, INK);
        fitLabel(label, r.w, r.h, font * 0.6);
        label.lineHeight = Math.round(font * 1.3);
        label.enableWrapText = true;
        label.string = riddleText(why);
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
