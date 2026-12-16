// @spec-source → 市井大街建築招牌（PROG-2-11990）
/**
 * BuildingSignsPanel — 市井大街每棟建築上方的招牌（單色圖示＋兩字名稱）
 *
 * 排版交給 BuildingSignModel（純邏輯）；這裡只負責節點、文字與點擊。
 * 招牌節點本身就是點擊範圍：按下時縮小（pressScale），放開才觸發 onTap，取消（拖出範圍）則還原。
 * 節點座標慣例同 LifeUiKit：anchor 0,0、position 為左下角；招牌外層 anchor 0.5，方便按下時以中心縮放。
 */
import { Label, Node, UITransform } from 'cc';
import { fitLabel, hexToColor, makeBox, makeLabel, newUiNode, placeBox } from './LifeUiKit';
import { pressedScale, signOf, storefrontRect } from '../BuildingSignModel';
import type { BuildingSignConfig, Storefront } from '../BuildingSignModel';

export interface BuildingSignsOptions {
    cfg: BuildingSignConfig;
    t: (key: string) => string;
    onTap: (venueId: string) => void;
}

interface SignView {
    at: Storefront;
    wrapper: Node;
    board: Node;
    label: Label;
}

export class BuildingSignsPanel {
    private readonly views: SignView[] = [];
    private layer!: Node;

    private constructor(private readonly opts: BuildingSignsOptions) {}

    /** 在 parent 下建立店門招牌（只有底圖上畫得出店門的那幾家）；位置由 relayout 排 */
    public static create(parent: Node, opts: BuildingSignsOptions): BuildingSignsPanel {
        const panel = new BuildingSignsPanel(opts);
        panel.build(parent);
        return panel;
    }

    /** 招牌位置跟著某一張場景底圖，換到別的場景就整層收起 */
    public setScene(sceneId: string): void {
        this.layer.active = sceneId === this.opts.cfg.storefronts.sceneId;
    }

    private build(parent: Node): void {
        const style = this.opts.cfg.style;
        this.layer = newUiNode('BuildingSigns', parent);
        this.layer.active = false;
        for (const at of this.opts.cfg.storefronts.signs) {
            const entry = signOf(this.opts.cfg, at.venueId);
            if (!entry) continue;
            const wrapper = newUiNode(`Sign_${at.venueId}`, this.layer);
            wrapper.getComponent(UITransform)!.setAnchorPoint(0.5, 0.5);
            const board = makeBox(wrapper, 'Board', hexToColor(style.boardColor));
            const label = makeLabel(wrapper, 'Name', 26, hexToColor(style.textColor));
            label.string = this.opts.t(entry.name);
            const view: SignView = { at, wrapper, board, label };
            wrapper.on(Node.EventType.TOUCH_START, () => this.press(view, true));
            wrapper.on(Node.EventType.TOUCH_CANCEL, () => this.press(view, false));
            wrapper.on(Node.EventType.TOUCH_END, () => {
                this.press(view, false);
                this.opts.onTap(at.venueId);
            });
            this.views.push(view);
        }
    }

    /** 依畫面寬高重排（原點在畫面中心，和滿版底圖同一比例） */
    public relayout(w: number, h: number): void {
        for (const view of this.views) {
            const r = storefrontRect(view.at, this.opts.cfg.storefronts, w, h);
            placeBox(view.wrapper, r.x + r.w / 2, r.y + r.h / 2, r.w, r.h);
            placeBox(view.board, -r.w / 2, -r.h / 2, r.w, r.h);
            fitLabel(view.label, r.w, r.h, 4);
            view.label.node.setPosition(-r.w / 2 + 4, -r.h / 2, 0);
        }
    }

    private press(view: SignView, down: boolean): void {
        const s = down ? pressedScale(this.opts.cfg.style) : 1;
        view.wrapper.setScale(s, s, 1);
    }
}
