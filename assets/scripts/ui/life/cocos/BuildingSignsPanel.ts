// @spec-source → 市井大街建築招牌（PROG-2-11990）
/**
 * BuildingSignsPanel — 市井大街每棟建築上方的招牌（單色圖示＋兩字名稱）
 *
 * 排版交給 BuildingSignModel（純邏輯）；這裡只負責節點、文字與點擊。
 * 招牌節點本身就是點擊範圍：按下時縮小（pressScale），放開才觸發 onTap，取消（拖出範圍）則還原。
 * 節點座標慣例同 LifeUiKit：anchor 0,0、position 為左下角；招牌外層 anchor 0.5，方便按下時以中心縮放。
 */
import { Label, Node, SpriteFrame, UITransform } from 'cc';
import { fitLabel, hexToColor, makeBox, makeLabel, newUiNode, placeBox } from './LifeUiKit';
import { pressedScale, signBoardRect, signOf, signRects } from '../BuildingSignModel';
import type { BuildingSignConfig } from '../BuildingSignModel';
import type { StreetLayout } from '../LifeStreetModel';

export interface BuildingSignsOptions {
    cfg: BuildingSignConfig;
    venues: readonly string[];
    /** 符號圖集的部件 → 單色圖示 frame */
    frameOf: (part: string) => SpriteFrame | null;
    t: (key: string) => string;
    onTap: (venueId: string) => void;
}

interface SignView {
    venueId: string;
    wrapper: Node;
    board: Node;
    icon: Node;
    label: Label;
}

export class BuildingSignsPanel {
    private readonly views: SignView[] = [];

    private constructor(private readonly opts: BuildingSignsOptions) {}

    /** 在 parent 下建立所有招牌（每棟街上建築一塊）；之後由 relayout 排位置 */
    public static create(parent: Node, opts: BuildingSignsOptions): BuildingSignsPanel {
        const panel = new BuildingSignsPanel(opts);
        panel.build(parent);
        return panel;
    }

    private build(parent: Node): void {
        const style = this.opts.cfg.style;
        const layer = newUiNode('BuildingSigns', parent);
        for (const venueId of this.opts.venues) {
            const entry = signOf(this.opts.cfg, venueId);
            if (!entry) continue;
            const wrapper = newUiNode(`Sign_${venueId}`, layer);
            wrapper.getComponent(UITransform)!.setAnchorPoint(0.5, 0.5);
            const board = makeBox(wrapper, 'Board', hexToColor(style.boardColor));
            const icon = makeBox(wrapper, 'Icon', hexToColor(style.iconColor), this.opts.frameOf(entry.icon));
            const label = makeLabel(wrapper, 'Name', 26, hexToColor(style.textColor));
            label.string = this.opts.t(entry.name);
            const view: SignView = { venueId, wrapper, board, icon, label };
            wrapper.on(Node.EventType.TOUCH_START, () => this.press(view, true));
            wrapper.on(Node.EventType.TOUCH_CANCEL, () => this.press(view, false));
            wrapper.on(Node.EventType.TOUCH_END, () => {
                this.press(view, false);
                this.opts.onTap(venueId);
            });
            this.views.push(view);
        }
    }

    /** 依街道版面重排所有招牌（橫式／直式、畫面尺寸變動時呼叫） */
    public relayout(layout: StreetLayout): void {
        const style = this.opts.cfg.style;
        for (const cell of layout.cells) {
            const view = this.views.find((v) => v.venueId === cell.sceneId);
            if (!view) continue;
            const board = signBoardRect(cell.building, layout.ground, style);
            const rects = signRects(board, style);
            const cx = board.x + board.w / 2;
            const cy = board.y + board.h / 2;
            placeBox(view.wrapper, cx, cy, board.w, board.h);
            placeBox(view.board, -board.w / 2, -board.h / 2, board.w, board.h);
            placeBox(view.icon, rects.icon.x - cx, rects.icon.y - cy, rects.icon.w, rects.icon.h);
            fitLabel(view.label, rects.label.w, rects.label.h, 0);
            view.label.node.setPosition(rects.label.x - cx, rects.label.y - cy, 0);
        }
    }

    private press(view: SignView, down: boolean): void {
        const s = down ? pressedScale(this.opts.cfg.style) : 1;
        view.wrapper.setScale(s, s, 1);
    }
}
