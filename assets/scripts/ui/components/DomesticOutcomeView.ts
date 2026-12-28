/**
 * DomesticOutcomeView — 內政成果演出（View 層）。
 *
 * - 派將成功後由大廳呼叫 show(host, cue)：中央彈出插圖框，數字飄字跳動（例如「糧草 +138」），光暈粒子一閃。
 * - 插圖：DOMESTIC_ART_PATHS 有路徑就 resources.load 換上；沒有（或載入失敗）用色塊＋圖示佔位。圖到了只要填路徑即自動換上。
 * - 點擊：演出中點一下 = 略過到終幀；終幀後點一下 = 收起。
 * - 減少動態（loadReduceMotionPref）：不跳字、不發粒子，只顯示終幀文字。
 * - 全程式建構、只建一次，之後重用節點；收起時隱藏不銷毀（同 SeasonNewsPopup 的做法）。
 * - 時間與狀態全在 DomesticOutcomeRun（純邏輯）；本檔只把 OutcomeFrame 畫到節點上。
 */
import { Color, Graphics, Label, Node, Sprite, SpriteFrame, Tween, Vec3, UIOpacity, UITransform, Widget, game, director, Director, tween } from 'cc';
import { services } from '../../core/managers/ServiceLoader';
import type { Lease, ResourceScope } from '../../core/systems/ResourceScope';
import { loadReduceMotionPref } from '../../core/systems/BattleSettingsView';
import type { DomesticTaskId } from '../../core/systems/DomesticTasks';
import { domesticArtFor, DOMESTIC_PLACEHOLDER_COLOR, type OutcomeCue, type OutcomeFrame } from '../core/DomesticOutcomePlayback';
import {
    advanceOutcomeRun,
    frameOfRun,
    outcomeDisplayText,
    skipOutcomeRun,
    startOutcomeRun,
    type OutcomeRun,
} from '../core/DomesticOutcomeRun';

const SHADE = new Color(0, 0, 0, 140);
const PAPER_FILL = new Color(246, 236, 210, 255);
const PAPER_BORDER = new Color(96, 66, 30, 255);
const INK = new Color(48, 34, 20, 255);
const GOLD = new Color(255, 214, 120, 255);
const PARTICLE_COUNT = 12;

type StopEvent = { propagationStopped?: boolean };

export class DomesticOutcomeView {
    private _root: Node | null = null;
    private _host: Node | null = null;
    private _paper!: Node;
    private _paperGraphics!: Graphics;
    private _shade!: Graphics;
    private _art!: Node;
    private _artOpacity!: UIOpacity;
    private _artBlock!: Graphics;
    private _glyph!: Label;
    private _image!: Sprite;
    private _glow!: Graphics;
    private _particles: Node[] = [];
    private _value!: Label;
    private _taskLabel!: Label;
    private _hint!: Label;
    private _run: OutcomeRun | null = null;
    /** Other outcomes of the same season listed under the animated one */
    private _more = '';
    private _resolve: (() => void) | null = null;
    /** 每次 show 遞增；非同步載圖回來時比對，避免舊圖蓋到新演出 */
    private _token = 0;
    /** 插圖的借用（掛在本視圖的範圍上）；收起或換圖時才還 */
    private _lease: Lease<SpriteFrame> | null = null;
    private _res: ResourceScope | null = null;

    private get res(): ResourceScope {
        return this._res ??= services().resource.scope('DomesticOutcomeView');
    }

    get active(): boolean { return !!this._root?.isValid && this._root.active && this._run !== null; }

    /** 掛在 host（一般傳 Canvas 節點）最上層；同時只演一則，重複呼叫會先收起前一則 */
    show(host: Node, cue: OutcomeCue, more: readonly OutcomeCue[] = []): Promise<void> {
        this.dismiss();
        const root = this._ensureBuilt(host);
        const token = ++this._token;
        const reduceMotion = loadReduceMotionPref();
        const run = startOutcomeRun(cue, reduceMotion);
        this._run = run;
        this._more = more.map((other) => `\n${other.resourceLabel} +${other.amount}`).join('');
        this._value.string = outcomeDisplayText(run, frameOfRun(run)) + this._more;
        const kinds = Array.from(new Set([cue, ...more].map((item) => item.taskId)), (id) => this._kindName(id));
        this._taskLabel.string = services().i18n.t('ui.domesticOutcome.task', kinds.join('·'));
        this._hint.string = services().i18n.t('ui.domesticOutcome.skip');
        this._applyArt(cue.taskId, token);
        root.active = true;
        root.setSiblingIndex(host.children.length - 1);
        this._layout();
        this._render(this._frame());
        director.on(Director.EVENT_BEFORE_UPDATE, this._tick, this);
        // 進場：插圖框由小放大，一次性
        Tween.stopAllByTarget(this._paper);
        this._paper.setScale(new Vec3(0.86, 0.86, 1));
        tween(this._paper).to(0.22, { scale: new Vec3(1, 1, 1) }, { easing: 'backOut' }).start();
        return new Promise<void>((resolve) => { this._resolve = resolve; });
    }

    /** 點擊：演出中略過到終幀；終幀後收起 */
    tap(): void {
        if (!this._run) return;
        if (!this._frame().done) {
            skipOutcomeRun(this._run);
            this._render(this._frame());
            return;
        }
        this.dismiss();
    }

    /** 收起（不銷毀節點，下次重用）並完成 show() 的 Promise */
    dismiss(): void {
        director.off(Director.EVENT_BEFORE_UPDATE, this._tick, this);
        if (this._paper?.isValid) Tween.stopAllByTarget(this._paper);
        if (this._root?.isValid) this._root.active = false;
        this._run = null;
        this._token++;
        this._releaseArt();
        const done = this._resolve;
        this._resolve = null;
        done?.();
    }

    /** 場景離開時真正銷毀 */
    dispose(): void {
        this.dismiss();
        if (this._host?.isValid) this._host.off(Node.EventType.SIZE_CHANGED, this._layout, this);
        if (this._root?.isValid) this._root.destroy();
        this._root = null;
        this._host = null;
        this._res?.dispose();
        this._res = null;
    }

    private _tick(): void {
        if (!this._run) return;
        const frame = advanceOutcomeRun(this._run, game.deltaTime);
        this._render(frame);
        if (frame.done) director.off(Director.EVENT_BEFORE_UPDATE, this._tick, this);
    }

    private _frame(): OutcomeFrame {
        return this._run ? frameOfRun(this._run) : { shownAmount: 0, illustrationAlpha: 1, glow: 0, particles: 0, done: true };
    }

    /** 把一幀畫到節點：數字、插圖透明度、光暈、粒子、提示文字 */
    private _render(frame: OutcomeFrame): void {
        if (!this._run) return;
        this._value.string = outcomeDisplayText(this._run, frame) + this._more;
        this._artOpacity.opacity = Math.round(255 * frame.illustrationAlpha);
        this._hint.string = services().i18n.t(frame.done ? 'ui.domesticOutcome.close' : 'ui.domesticOutcome.skip');
        this._glow.node.active = frame.glow > 0;
        if (frame.glow > 0) {
            const r = this._glowRadius();
            this._glow.clear();
            this._glow.fillColor = new Color(GOLD.r, GOLD.g, GOLD.b, Math.round(160 * frame.glow));
            this._glow.circle(0, 0, r);
            this._glow.fill();
        }
        const ring = this._paperW() * 0.36;
        const spin = this._run.elapsedSec * 1.5;
        this._particles.forEach((node, i) => {
            const on = i < frame.particles;
            node.active = on;
            if (!on) return;
            const angle = (i / PARTICLE_COUNT) * Math.PI * 2 + spin;
            const spread = ring * (1 + (1 - frame.glow) * 0.5);
            node.setPosition(Math.cos(angle) * spread, this._artY() + Math.sin(angle) * spread, 0);
        });
    }

    /** 先拿掉畫面上的插圖，再還掉借用 */
    private _releaseArt(): void {
        if (this._image?.isValid) this._image.spriteFrame = null;
        const lease = this._lease;
        this._lease = null;
        lease?.release();
    }

    private _applyArt(taskId: DomesticTaskId, token: number): void {
        this._releaseArt();
        this._artBlock.node.active = true;
        this._glyph.string = services().i18n.t(`ui.domesticOutcome.glyph.${taskId}`);
        this._image.node.active = false;
        // 有路徑就嘗試載圖；載不到（或還沒出圖）維持色塊佔位
        const art = domesticArtFor(taskId, () => true);
        if (!art.path) return;
        const path = art.path.replace(/\.(png|jpg|jpeg)$/i, '');
        this.res.load<SpriteFrame>(path, 'sprite').then((lease: Lease<SpriteFrame> | null) => {
            if (!lease) return;
            if (token !== this._token || !this._root?.isValid) { lease.release(); return; }
            this._lease = lease;
            this._image.spriteFrame = lease.asset;
            this._image.node.active = true;
            this._artBlock.node.active = false;
            this._glyph.node.active = false;
        }, () => undefined);
    }

    private _ensureBuilt(host: Node): Node {
        if (this._root?.isValid && this._host === host) return this._root;
        if (this._root) this.dispose();
        const root = new Node('DomesticOutcomeView');
        root.layer = host.layer;
        root.addComponent(UITransform);
        // 吃掉點擊：略過或收起，不點穿到大廳
        root.on(Node.EventType.TOUCH_END, (event?: StopEvent) => { if (event) event.propagationStopped = true; this.tap(); });
        const widget = root.addComponent(Widget);
        widget.isAlignLeft = widget.isAlignRight = widget.isAlignTop = widget.isAlignBottom = true;
        widget.left = widget.right = widget.top = widget.bottom = 0;

        this._shade = this._child(root, 'Shade').addComponent(Graphics);
        this._paper = this._child(root, 'Paper');
        this._paperGraphics = this._paper.addComponent(Graphics);

        this._glow = this._child(this._paper, 'Glow').addComponent(Graphics);
        this._art = this._child(this._paper, 'Art');
        this._artOpacity = this._art.addComponent(UIOpacity);
        this._artBlock = this._child(this._art, 'Block').addComponent(Graphics);
        this._glyph = this._child(this._art, 'Glyph').addComponent(Label);
        this._styleLabel(this._glyph.node, this._glyph, INK, Label.HorizontalAlign.CENTER);
        this._image = this._child(this._art, 'Image').addComponent(Sprite);
        this._image.sizeMode = Sprite.SizeMode.CUSTOM;
        this._image.node.active = false;
        this._particles = [];
        for (let i = 0; i < PARTICLE_COUNT; i++) {
            const node = this._child(this._paper, `Particle${i}`);
            const g = node.addComponent(Graphics);
            g.fillColor = GOLD;
            g.circle(0, 0, 6);
            g.fill();
            node.active = false;
            this._particles.push(node);
        }
        this._value = this._styleLabel(this._child(this._paper, 'Value'), null, INK, Label.HorizontalAlign.CENTER);
        this._taskLabel = this._styleLabel(this._child(this._paper, 'Task'), null, INK, Label.HorizontalAlign.CENTER);
        this._hint = this._styleLabel(this._child(this._paper, 'Hint'), null, INK, Label.HorizontalAlign.CENTER);

        host.addChild(root);
        host.on(Node.EventType.SIZE_CHANGED, this._layout, this);
        this._root = root;
        this._host = host;
        return root;
    }

    private _child(parent: Node, name: string): Node {
        const node = new Node(name);
        node.layer = parent.layer;
        node.addComponent(UITransform);
        parent.addChild(node);
        return node;
    }

    private _kindName(taskId: DomesticTaskId): string {
        return services().i18n.t(`ui.domesticOutcome.kind.${taskId}`);
    }

    private _styleLabel(node: Node, existing: Label | null, color: Color, align: number): Label {
        const label = existing ?? node.addComponent(Label);
        label.color = color;
        label.overflow = Label.Overflow.SHRINK;
        label.enableWrapText = true;
        label.horizontalAlign = align;
        label.verticalAlign = Label.VerticalAlign.CENTER;
        const font = services().i18n.getFont('body');
        if (font) label.font = font;
        return label;
    }

    private _paperW(): number {
        return this._paper.getComponent(UITransform)?.contentSize.width ?? 0;
    }

    private _artY(): number {
        return (this._paper.getComponent(UITransform)?.contentSize.height ?? 0) * 0.16;
    }

    private _glowRadius(): number {
        return this._paperW() * 0.4;
    }

    /** 依宿主可視尺寸重排：插圖框取比例大小，子節點全用框的比例定位 */
    private _layout(): void {
        if (!this._root?.isValid || !this._host?.isValid) return;
        const hostSize = this._host.getComponent(UITransform)?.contentSize;
        if (!hostSize || hostSize.width <= 0 || hostSize.height <= 0) return;
        const w = Math.round(hostSize.width * 0.6);
        const h = Math.round(hostSize.height * 0.62);

        this._root.getComponent(UITransform)!.setContentSize(hostSize.width, hostSize.height);
        this._shade.clear();
        this._shade.fillColor = SHADE;
        this._shade.rect(-hostSize.width / 2, -hostSize.height / 2, hostSize.width, hostSize.height);
        this._shade.fill();

        this._paper.getComponent(UITransform)!.setContentSize(w, h);
        this._paperGraphics.clear();
        this._paperGraphics.fillColor = PAPER_FILL;
        this._paperGraphics.strokeColor = PAPER_BORDER;
        this._paperGraphics.lineWidth = Math.max(3, Math.round(h * 0.006));
        this._paperGraphics.roundRect(-w / 2, -h / 2, w, h, Math.round(h * 0.03));
        this._paperGraphics.fill();
        this._paperGraphics.stroke();

        // 插圖區：色塊（依項目主色）＋圖示字；有圖時 Image 蓋上去
        const artW = Math.round(w * 0.72);
        const artH = Math.round(h * 0.5);
        this._art.setPosition(0, this._artY(), 0);
        this._art.getComponent(UITransform)!.setContentSize(artW, artH);
        const kind = this._run?.plan.cue.taskId;
        const [cr, cg, cb] = hexToRgb(kind ? DOMESTIC_PLACEHOLDER_COLOR[kind] : '#6b8f3a');
        this._artBlock.node.getComponent(UITransform)!.setContentSize(artW, artH);
        this._artBlock.clear();
        this._artBlock.fillColor = new Color(cr, cg, cb, 255);
        this._artBlock.roundRect(-artW / 2, -artH / 2, artW, artH, Math.round(h * 0.02));
        this._artBlock.fill();
        this._glyph.node.setPosition(0, 0, 0);
        this._glyph.node.getComponent(UITransform)!.setContentSize(artW, artH);
        this._glyph.fontSize = Math.max(14, Math.round(artH * 0.5));
        this._glyph.lineHeight = this._glyph.fontSize + 4;
        this._image.node.getComponent(UITransform)!.setContentSize(artW, artH);

        this._glow.node.setPosition(0, this._artY(), 0);
        this._layoutText(this._value.node, this._value, 0, -h * 0.2, w * 0.9, h * (this._more ? 0.16 : 0.1), Math.max(16, Math.round(h * (this._more ? 0.05 : 0.07))));
        this._layoutText(this._taskLabel.node, this._taskLabel, 0, -h * 0.31, w * 0.9, h * 0.07, Math.max(12, Math.round(h * 0.045)));
        this._layoutText(this._hint.node, this._hint, 0, -h * 0.43, w * 0.9, h * 0.07, Math.max(12, Math.round(h * 0.04)));
    }

    private _layoutText(node: Node, label: Label, x: number, y: number, width: number, height: number, size: number): void {
        node.setPosition(x, y, 0);
        node.getComponent(UITransform)!.setContentSize(Math.round(width), Math.round(height));
        label.fontSize = size;
        label.lineHeight = Math.round(size * 1.3);
    }
}

function hexToRgb(hex: string): [number, number, number] {
    const n = parseInt(hex.replace('#', ''), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
