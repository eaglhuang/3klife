// @spec-source → 1227-a 載入頁整頁重做
/**
 * LoadingHeroPage — 載入頁的畫面：背景、全彩立繪、名字稱號、台詞、小提示、進度。
 * 只負責畫；挑哪一位武將、拿哪些圖路徑由呼叫端決定。
 */
import { Color, Graphics, Label, Node, Sprite, SpriteFrame, UITransform, view } from 'cc';
import { GeneralArtView } from '../components/GeneralArtView';
import { MaterialPlate } from '../components/MaterialPlate';
import type { GeneralArtKind } from '../core/GeneralArt';
import { coverFitSize } from '../core/LoadingBackgroundFit';
import { estimateTextWidth } from '../core/PremiumKitLogic';
import { uiHostInsets, uiInk, uiLabel, uiMaterial, uiNode, uiPlace, uiPx, uiString, uiWrite } from '../kit/UiKitNodes';
import { LOADING_HERO, loadingClamp, loadingHeroLayout, type LoadingBox, type LoadingHeroText } from './LoadingHeroModel';
import { LoadingHeroSwap } from './LoadingHeroSwap';

const BG_PORTRAIT = 'sprites/ui_bg/lobby_hall_autumn_bg_portrait';
const BG_LANDSCAPE = 'sprites/ui_bg/lobby_hall_autumn_bg';
const BAR_BACK = new Color(23, 68, 90, 70);
const BAR_FILL = new Color(36, 122, 150, 255);

export type LoadingHeroView = LoadingHeroText;

export class LoadingHeroPage {
    public readonly node: Node;
    private readonly _bg: Node;
    private readonly _swap: LoadingHeroSwap<GeneralArtView>;
    private _heroBox: LoadingBox | null = null;
    private readonly _panel: Node;
    private readonly _text: Node;
    private readonly _bar: Graphics;
    private readonly _percent: Label;
    private _view: LoadingHeroView | null = null;
    private _hint = '';
    private _progress = { label: '', ratio: 0 };
    private _bgSeq = 0;

    /** loadBackground：背景圖由呼叫端借、呼叫端還 */
    constructor(parent: Node, private readonly _loadBackground: (path: string) => Promise<SpriteFrame | null>) {
        this.node = uiNode(parent, 'LoadingHeroPage');
        this._bg = uiNode(this.node, 'Background');
        const layer = (name: string): GeneralArtView => {
            const node = uiNode(this.node, name);
            const view = node.addComponent(GeneralArtView);
            node.active = false;
            return view;
        };
        this._swap = new LoadingHeroSwap(layer('HeroA'), layer('HeroB'));
        this._panel = uiNode(this.node, 'Panel');
        this._text = uiNode(this.node, 'Text');
        this._bar = uiNode(this.node, 'Bar').addComponent(Graphics);
        this._percent = uiLabel(this.node, 'Percent');
        this.listen();
    }

    public listen(): void {
        view.off('canvas-resize', this.layout, this);
        view.on('canvas-resize', this.layout, this);
    }

    public show(next: LoadingHeroView): void {
        this._view = next;
        this.layout();
    }

    /** 背後那層先載這位；載好時叫 onReady（畫面不變） */
    public prepare(id: string, kind: GeneralArtKind): void {
        void this._swap.prepare(id, kind);
    }

    public set onReady(listener: (id: string) => void) {
        this._swap.onReady = listener;
    }

    /** 這位載好了就換上來 */
    public commit(id: string): boolean {
        if (!this._swap.commit(id)) return false;
        this._swap.back.node.active = false;
        this._placeHero();
        return true;
    }

    public setHint(hint: string): void {
        this._hint = hint;
        this.layout();
    }

    public setProgress(label: string, ratio: number): void {
        this._progress = { label, ratio: Math.min(1, Math.max(0, ratio || 0)) };
        this._drawProgress();
    }

    /** 離開場景前呼叫：先把 sprite 脫鉤，之後呼叫端才歸還圖（同步） */
    public release(): void {
        view.off('canvas-resize', this.layout, this);
        this._bgSeq += 1;
        const sprite = this.node.isValid ? this._bg.getComponent(Sprite) : null;
        if (sprite) sprite.spriteFrame = null;
        // 場景銷毀時子節點先被拆掉，兩層元件自己的 onDestroy 會還圖，這裡不可再碰它們
        if (this.node.isValid) this._swap.reset();
    }

    /** 畫面中心為原點的版面（設計單位） */
    private _boxes(): { full: { w: number; h: number }; at: (box: LoadingBox) => LoadingBox; css: ReturnType<typeof loadingHeroLayout> } {
        const size = view.getVisibleSize();
        const host = this.node.parent!;
        const inset = uiHostInsets(host);
        const px = uiPx(1);
        const parts = { title: !!this._view?.title, quote: !!this._view?.quote, hint: !!this._hint };
        const css = loadingHeroLayout((size.width - inset.left - inset.right) / px, (size.height - inset.top - inset.bottom) / px, parts);
        const cx = (inset.left - inset.right) / 2;
        const cy = (inset.bottom - inset.top) / 2;
        return { full: { w: size.width, h: size.height }, css, at: (b) => ({ x: cx + b.x * px, y: cy + b.y * px, w: b.w * px, h: b.h * px }) };
    }

    public layout(): void {
        if (!this.node.isValid) return;
        const { full, at, css } = this._boxes();
        uiPlace(this.node, { x: 0, y: 0, w: full.w, h: full.h });
        void this._drawBackground(full.w, full.h);
        uiPlace(this._panel, at(css.panel));
        MaterialPlate.attach(this._panel, { kind: 'panel', material: uiMaterial(this._panel) });
        this._text.destroyAllChildren();
        const material = uiMaterial(this._text);
        const write = (name: string, value: string, box: LoadingBox, font: number, bold: boolean, wrap: boolean): void => {
            const label = uiLabel(this._text, name);
            uiWrite(label, value, at(box), font, wrap);
            if (wrap) label.horizontalAlign = 0;
            uiInk(label, material, bold);
        };
        const shown = this._view;
        if (shown) {
            write('Name', shown.name, css.name, LOADING_HERO.name, true, false);
            if (shown.title) write('Title', shown.title, css.title, LOADING_HERO.text, false, false);
            if (shown.quote) write('Quote', loadingClamp(shown.quote, css.quote.w, css.textLines, estimateTextWidth), css.quote, LOADING_HERO.text, true, true);
        }
        if (this._hint) {
            const hint = `${uiString({ key: 'ui.mingjing.loading.tip_label', zhTW: '小提示' })}：${this._hint}`;
            write('Hint', loadingClamp(hint, css.hint.w, css.textLines, estimateTextWidth), css.hint, LOADING_HERO.text, false, true);
        }
        this._drawProgress();
        this._heroBox = at(css.hero);
        this._placeHero();
    }

    private _drawProgress(): void {
        if (!this.node.isValid || !this.node.parent) return;
        const { at, css } = this._boxes();
        const bar = at(css.bar);
        this._bar.clear();
        this._bar.fillColor = BAR_BACK;
        this._bar.rect(bar.x - bar.w / 2, bar.y - bar.h / 2, bar.w, bar.h);
        this._bar.fill();
        this._bar.fillColor = BAR_FILL;
        this._bar.rect(bar.x - bar.w / 2, bar.y - bar.h / 2, bar.w * this._progress.ratio, bar.h);
        this._bar.fill();
        // 有真百分比時用現有四語鍵；總數未知時照呼叫端的字
        const label = this._progress.label.includes('%')
            ? uiString({ key: 'ui.mingjing.loading.progress', zhTW: '載入中 {0}%', args: [String(Math.floor(this._progress.ratio * 100))] })
            : this._progress.label;
        uiWrite(this._percent, label, at(css.percent), LOADING_HERO.text);
        uiInk(this._percent, uiMaterial(this._percent.node), true);
    }

    private async _drawBackground(width: number, height: number): Promise<void> {
        const seq = ++this._bgSeq;
        const frame = await this._loadBackground(height >= width ? BG_PORTRAIT : BG_LANDSCAPE);
        if (!frame || !this._bg.isValid || seq !== this._bgSeq) return;
        this._fill(this._bg, frame, coverFitSize(frame.originalSize.width, frame.originalSize.height, width, height));
    }

    /** 全彩、等比放進框裡、腳貼框底 */
    private _placeHero(): void {
        const view = this._swap.front;
        const box = this._heroBox;
        const img = view.sourceSize;
        if (!box || !view.node.isValid) return;
        view.node.active = !!img;
        if (!img) return;
        const k = Math.min(box.w / Math.max(1, img.width), box.h / Math.max(1, img.height));
        const size = { width: img.width * k, height: img.height * k };
        view.node.getComponent(UITransform)?.setContentSize(size.width, size.height);
        view.node.setPosition(box.x, box.y - box.h / 2 + size.height / 2, 0);
        view.refit();
    }

    private _fill(node: Node, frame: SpriteFrame, size: { width: number; height: number }): void {
        const sprite = node.getComponent(Sprite) ?? node.addComponent(Sprite);
        sprite.sizeMode = Sprite.SizeMode.CUSTOM;
        sprite.spriteFrame = frame;
        node.getComponent(UITransform)?.setContentSize(size.width, size.height);
    }
}
