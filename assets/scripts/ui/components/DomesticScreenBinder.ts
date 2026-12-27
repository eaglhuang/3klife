// @spec-source → 內政新畫面設計（PROG-2-12384）
/**
 * DomesticScreenBinder — 內政新畫面的畫面層：把 DomesticMainModel 套到 domestic-screen 版面、掛彩圈大頭與選人列、綁按鈕。
 *
 * 規則與文字都在 DomesticMainModel；這裡只重畫與轉送點擊。
 * 方向切換後版面會整個重建，重新呼叫 attach() 即可。
 *
 * Unity 對照：掛在畫面 Prefab 上的 View 腳本。
 */
import { Button, Color, Node, UITransform, view, Widget } from 'cc';
import type { DomesticTaskResult } from '../../core/systems/DomesticTasks';
import { uxNeedsLatinWrap } from '../coreux/UxDraw';
import { DomesticActOutcome, DomesticMainModel, DomesticSeat } from '../core/DomesticMainModel';
import { DOMESTIC_SEAT_NODE, domesticScreenNodes, domesticTileScale } from '../core/DomesticScreenView';
import type { UITemplateBinder } from '../core/UITemplateBinder';
import { GeneralPickerSheet } from './GeneralPickerSheet';
import { GeneralRingAvatar } from './GeneralRingAvatar';

export interface DomesticScreenHooks {
    toast(message: string): void;
    /** 做完一件內政：播成果演出、更新大廳頂列 */
    onDone(result: DomesticTaskResult): void;
    onError(error: unknown): void;
    eventLine(): string | null;
    journalPending(): boolean;
}

const SEATS = Object.keys(DOMESTIC_SEAT_NODE) as DomesticSeat[];
const RAISE_FACE = 'raise';
const PRESS_SCALE = 0.96;

export class DomesticScreenBinder {
    private _binder: UITemplateBinder | null = null;
    private _root: Node | null = null;
    private _sheet: GeneralPickerSheet | null = null;
    private readonly _faces = new Map<string, GeneralRingAvatar>();
    /** 舉手條出現時格子區要往下讓的距離，取自版面 */
    private _gridTop = 0;
    /** 長句換行前的框高與上緣，換回短句時還原 */
    private readonly _oneLine = new WeakMap<UITransform, { height: number; top: number }>();
    private _journalLabel = '';
    private _busy = false;

    constructor(private readonly _model: DomesticMainModel, private readonly _hooks: DomesticScreenHooks) {}

    /** root 是畫面宿主節點；版面重建後要再呼叫一次 */
    public attach(root: Node, binder: UITemplateBinder): void {
        this.detach();
        this._root = root;
        this._binder = binder;
        this._gridTop = binder.getNode('taskGrid')?.getComponent(Widget)?.top ?? 0;
        this._journalLabel = binder.getLabel('btnOpenJournalHubLabel')?.string ?? '';
        for (const seat of SEATS) {
            const s = DOMESTIC_SEAT_NODE[seat];
            this._addFace(seat, binder.getNode(`face${s}`));
            this._tap(`btnGov${s}`, () => this._say(this._model.open(seat)));
            if (seat !== 'magistrate') this._tap(`btn${s}`, () => { void this._run(() => this._model.act(seat)); });
        }
        this._addFace(RAISE_FACE, binder.getNode('raiseFace'));
        this._tap('btnAutoMode', () => { this._model.toggleAuto(); this.refresh(); });
        this._tap('btnRaiseYes', () => { void this._run(() => this._model.acceptTip()); });
        this._tap('btnRaiseNo', () => { this._model.hushTip(); this.refresh(); });
        this._sheet = new GeneralPickerSheet(root);
        view.on('canvas-resize', this._onResize, this);
    }

    public detach(): void {
        view.off('canvas-resize', this._onResize, this);
        for (const face of this._faces.values()) if (face.node.isValid) face.clear();
        this._faces.clear();
        this._sheet?.destroy();
        this._sheet = null;
        this._binder = null;
        this._root = null;
    }

    /** 關閉內政時呼叫：收起選人列、停動畫並放開頭像 */
    public close(): void {
        this._model.close();
        this._sheet?.close();
        for (const face of this._faces.values()) if (face.node.isValid) face.clear();
    }

    public refresh(): void {
        const binder = this._binder;
        if (!binder || !this._root?.isValid) return;
        const main = this._model.main();
        const nodes = domesticScreenNodes(main, { eventLine: this._hooks.eventLine(), journalPending: this._hooks.journalPending(), journalLabel: this._journalLabel });
        binder.setTexts(nodes.texts);
        binder.setActives(nodes.actives);
        for (const [id, hex] of Object.entries(nodes.colors)) {
            const label = binder.getLabel(id);
            if (label) label.color = new Color().fromHEX(hex);
        }
        this._wrapLongLatin('autoDesc', 60);
        this._wrapLongLatin('titleMagistrate', 112, 12);
        for (const tile of main.tiles) this._faces.get(tile.seat)?.render(tile.face);
        // 舉手的一定是某格主事，直接用那一格的圈與數字
        const raiser = main.raise && main.tiles.find((tile) => tile.face.raising);
        if (raiser) this._faces.get(RAISE_FACE)?.render({ ...raiser.face, raising: false });
        this._layout(!!main.raise);
        this._refreshSheet();
    }

    /** 英文長句單行會縮得太小：框加高成兩行（仍是 SHRINK）；中日文不動 */
    private _wrapLongLatin(id: string, tallHeight: number, tallTop?: number): void {
        const label = this._binder?.getLabel(id);
        const box = label?.node.getComponent(UITransform);
        if (!label || !box) return;
        const widget = label.node.getComponent(Widget);
        const base = this._oneLine.get(box) ?? { height: box.height, top: widget?.top ?? 0 };
        this._oneLine.set(box, base);
        const long = uxNeedsLatinWrap(label.string, label.fontSize, box.width);
        label.enableWrapText = long;
        box.height = long ? tallHeight : base.height;
        if (widget && tallTop !== undefined) widget.top = long ? tallTop : base.top;
        widget?.updateAlignment();
    }

    private _layout(raising: boolean): void {
        const binder = this._binder;
        const grid = binder?.getNode('taskGrid');
        const widget = grid?.getComponent(Widget);
        if (!binder || !grid || !widget) return;
        const strip = binder.getNode('raiseStrip');
        const stripBottom = (strip?.getComponent(Widget)?.top ?? 0) + (strip?.getComponent(UITransform)?.height ?? 0);
        widget.top = raising ? stripBottom + 18 : this._gridTop;
        widget.updateAlignment();
        for (const seat of SEATS) {
            const s = DOMESTIC_SEAT_NODE[seat];
            const tile = binder.getNode(`tile${s}`);
            const body = binder.getNode(`tile${s}Body`);
            const tileSize = tile?.getComponent(UITransform);
            const bodySize = body?.getComponent(UITransform);
            if (!tile || !body || !tileSize || !bodySize) continue;
            tile.getComponent(Widget)?.updateAlignment();
            for (const child of tile.children) if (child !== body) child.getComponent(Widget)?.updateAlignment();
            const scale = domesticTileScale(tileSize.contentSize, bodySize.contentSize);
            body.setScale(scale, scale, 1);
            body.setPosition(0, 0, 0);
        }
    }

    private _refreshSheet(): void {
        const picker = this._model.picker();
        if (!picker) {
            this._sheet?.close();
            return;
        }
        this._sheet?.show(picker, {
            onSelect: (id) => { this._model.select(id); this._refreshSheet(); },
            onButton: (id) => this._say(this._model.press(id)),
            onClose: () => { this._model.close(); this._refreshSheet(); },
        });
    }

    private async _run(action: () => Promise<DomesticActOutcome>): Promise<void> {
        // 存檔還沒寫完前再點一次不重複送
        if (this._busy) return;
        this._busy = true;
        try {
            const { result, message } = await action();
            if (message) this._hooks.toast(message);
            if (result?.ok) this._hooks.onDone(result);
        } catch (error) {
            this._hooks.onError(error);
        } finally {
            this._busy = false;
            this.refresh();
        }
    }

    private _say(message: string | null): void {
        if (message) this._hooks.toast(message);
        this.refresh();
    }

    private _onResize(): void {
        if (this._root?.isValid && this._root.activeInHierarchy) this.refresh();
    }

    private _addFace(key: string, holder: Node | null): void {
        if (!holder) return;
        holder.removeAllChildren();
        this._faces.set(key, new GeneralRingAvatar(holder, holder.getComponent(UITransform)!.width));
    }

    private _tap(id: string, handler: () => void): void {
        const button = this._binder?.getButton(id);
        if (!button) return;
        button.transition = Button.Transition.SCALE;
        button.zoomScale = PRESS_SCALE;
        button.node.off(Button.EventType.CLICK);
        button.node.on(Button.EventType.CLICK, handler, this);
    }
}

