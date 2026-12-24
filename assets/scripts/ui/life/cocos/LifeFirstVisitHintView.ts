/**
 * LifeFirstVisitHintView — 生活圈首次進入提示的最小氣泡（只負責畫面）。
 *
 *  - 氣泡一行字＋右側「略過」；點氣泡本體＝下一步；第 4 步後或略過即隱藏、存檔標記已看過。
 *  - 位置由 firstVisitHintRect 依父節點內容尺寸的錨點比例算出（812x375 不溢出）。
 *  - 文字走 t(key)（字串在 life-first-visit-hint.json 的 i18n 區塊，併入四語系表後生效）。
 *  - 節點皆設 UI_2D 層（newUiNode 內建）。
 */
import { tapGuard } from '../../../core/systems/TapGuardCore';
import { Color, Label, Node } from 'cc';
import type { HintStorage, FirstVisitHintConfig, FirstVisitHintState } from '../LifeFirstVisitHint';
import {
    DEFAULT_FIRST_VISIT_HINT_CONFIG, advanceFirstVisitHint, currentFirstVisitHintStep, firstVisitHintRect,
    firstVisitSkipRect, loadFirstVisitHint, saveFirstVisitHint, skipFirstVisitHint,
} from '../LifeFirstVisitHint';
import { fitButtonLabel, fitLabel, hexToColor, makeBox, makeLabel, newUiNode, placeBox } from './LifeUiKit';
import type { Translate } from './LifePanelView';

export class LifeFirstVisitHintView {
    private readonly _root: Node;
    private readonly _bubble: Node;
    private readonly _text: Label;
    private readonly _skip: Label;
    private readonly _skipNode: Node;
    private _state: FirstVisitHintState;

    public constructor(
        parent: Node,
        private readonly _t: Translate,
        private readonly _storage: HintStorage | null,
        private readonly _onFinished: () => void = () => undefined,
        private readonly _config: FirstVisitHintConfig = DEFAULT_FIRST_VISIT_HINT_CONFIG,
    ) {
        this._state = loadFirstVisitHint(_storage, _config);
        const root = newUiNode('LifeFirstVisitHint', parent);
        this._root = root;
        this._bubble = makeBox(root, 'Bubble', hexToColor('FFF6E0', 235));
        tapGuard.markRapid(this._bubble); // tap-to-advance text
        this._bubble.on(Node.EventType.TOUCH_END, () => this._advance());
        this._text = makeLabel(this._bubble, 'Text', 26, new Color(60, 40, 20, 255), 'left');
        // 英文、日文步驟較長：允許換行成兩行，SHRINK 只在兩行仍放不下時才縮字（否則單行會縮到看不清）
        this._text.enableWrapText = true;
        // 略過鈕與氣泡同層（不巢狀），點略過不會連帶觸發下一步
        this._skipNode = makeBox(root, 'SkipBtn', hexToColor('EADBC0', 255));
        this._skipNode.on(Node.EventType.TOUCH_END, () => this._skipAll());
        this._skip = makeLabel(this._skipNode, 'SkipText', 22, new Color(110, 80, 50, 255), 'center');
        this._root.active = false;
    }

    /** 依父節點內容尺寸排版（錨點比例），每次父節點尺寸變動時呼叫 */
    public layout(parentW: number, parentH: number): void {
        const r = firstVisitHintRect(parentW, parentH, this._config);
        // 內容座標以左下角為原點（firstVisitHintRect 的 x、y 由左下算起），根節點要放在畫面左下，否則整塊偏到右上
        placeBox(this._root, -parentW / 2, -parentH / 2, parentW, parentH);
        placeBox(this._bubble, r.x, r.y, r.w, r.h);
        const skip = firstVisitSkipRect(r);
        placeBox(this._skipNode, skip.x, skip.y, skip.w, skip.h);
        fitLabel(this._text, r.w - skip.w - 24, r.h, 12);
        fitButtonLabel(this._skip, skip.w, skip.h, 22);
    }

    /** 進入生活圈時呼叫：已看過就什麼都不顯示 */
    public show(): void {
        this._refresh();
    }

    public get visible(): boolean { return this._root.active; }
    public get state(): Readonly<FirstVisitHintState> { return this._state; }

    private _advance(): void {
        this._state = advanceFirstVisitHint(this._state, this._config);
        this._persist();
    }

    private _skipAll(): void {
        this._state = skipFirstVisitHint(this._state);
        this._persist();
    }

    private _persist(): void {
        saveFirstVisitHint(this._storage, this._state, this._config);
        this._refresh();
        if (this._state.seen) this._onFinished();
    }

    private _refresh(): void {
        const step = currentFirstVisitHintStep(this._state, this._config);
        this._root.active = step !== null;
        if (step === null) return;
        this._text.string = this._t(step.key);
        this._skip.string = this._t(this._config.skipKey);
    }
}
