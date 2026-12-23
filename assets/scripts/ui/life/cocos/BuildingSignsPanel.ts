// @spec-source → 市井大街建築招牌（PROG-2-11990）
/**
 * BuildingSignsPanel — 市井大街每棟建築上方的招牌（單色圖示＋兩字名稱）
 *
 * 排版交給 BuildingSignModel（純邏輯）；這裡只負責節點、文字與點擊。
 * 招牌節點本身就是點擊範圍：按下時縮小（pressScale），放開才觸發 onTap，取消（拖出範圍）則還原。
 * 節點座標慣例同 LifeUiKit：anchor 0,0、position 為左下角；招牌外層 anchor 0.5，方便按下時以中心縮放。
 */
import { Color, Label, Node, Sprite, UITransform } from 'cc';
import { hexToColor, makeBox, makeLabel, newUiNode, placeBox } from './LifeUiKit';
import { closedTagRect, portraitStorefront, pressedScale, storefrontRect } from '../BuildingSignModel';
import type { BuildingSignConfig, Storefront } from '../BuildingSignModel';
import type { Rect } from '../LifeStreetModel';

export interface BuildingSignsOptions {
    cfg: BuildingSignConfig;
    t: (key: string) => string;
    onTap: (venueId: string) => void;
}

interface SignView {
    at: Storefront;
    wrapper: Node;
    border: Node;
    board: Node;
    label: Label;
    /** 直式才啟用的整個店門點擊範圍 */
    door: Node;
    /** 這時段打烊：招牌變暗、掛小牌 */
    closed: boolean;
    plate: Node;
    plateLabel: Label;
}

/** 打烊時招牌底色乘這個係數變暗；字透明度降到這個值 */
const CLOSED_DIM = 0.45;
const CLOSED_TEXT_ALPHA = 150;
const CLOSED_KEY = 'life.sign.closed_tag';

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
            const wrapper = newUiNode(`Sign_${at.venueId}`, this.layer);
            wrapper.getComponent(UITransform)!.setAnchorPoint(0.5, 0.5);
            const border = makeBox(wrapper, 'Border', hexToColor(this.opts.cfg.storefronts.borderColor));
            const board = makeBox(wrapper, 'Board', hexToColor(at.color));
            const label = makeLabel(wrapper, 'Name', 26, hexToColor(style.textColor));
            // 打烊小牌：深底淺字，沒有觸控監聽（不攔觸控）；位置由 relayout 排
            const plate = makeBox(wrapper, 'Closed', hexToColor('2A1E14', 235));
            plate.active = false;
            const plateLabel = makeLabel(plate, 'Text', 13, hexToColor(style.textColor));
            plateLabel.verticalAlign = Label.VerticalAlign.CENTER;
            const text = this.opts.t(at.name);
            label.string = at.vertical ? Array.from(text).join('\n') : text;
            label.enableWrapText = at.vertical;
            const door = newUiNode(`Door_${at.venueId}`, this.layer);
            door.active = false;
            door.on(Node.EventType.TOUCH_END, () => this.opts.onTap(at.venueId));
            door.setSiblingIndex(0); // 墊在招牌下面
            const view: SignView = { at, wrapper, border, board, label, door, closed: false, plate, plateLabel };
            wrapper.on(Node.EventType.TOUCH_START, () => this.press(view, true));
            wrapper.on(Node.EventType.TOUCH_CANCEL, () => this.press(view, false));
            wrapper.on(Node.EventType.TOUCH_END, () => {
                this.press(view, false);
                this.opts.onTap(at.venueId);
            });
            this.views.push(view);
        }
    }

    /** 設定打烊名單（venueId）：名單內的招牌變暗、掛「打烊」小牌；不在名單的恢復原樣。 */
    public setClosed(venueIds: readonly string[]): void {
        const style = this.opts.cfg.style;
        for (const view of this.views) {
            const closed = venueIds.indexOf(view.at.venueId) >= 0;
            if (closed === view.closed) continue;
            view.closed = closed;
            const base = hexToColor(view.at.color);
            const dim = closed ? CLOSED_DIM : 1;
            view.board.getComponent(Sprite)!.color = new Color(base.r * dim, base.g * dim, base.b * dim, 255);
            view.label.color = hexToColor(style.textColor, closed ? CLOSED_TEXT_ALPHA : 255);
            view.plate.active = closed;
        }
    }

    /** 依畫面寬高重排（原點在畫面中心，和滿版底圖同一比例）；portrait 時 w 是整條街的寬 */
    public relayout(w: number, h: number, portrait = false): void {
        const list = portrait ? this.opts.cfg.storefronts.portraitSigns : undefined;
        for (const view of this.views) {
            const at = portraitStorefront(view.at, list);
            const door = list?.find((e) => e.venueId === at.venueId)?.door;
            view.door.active = !!door;
            if (door) {
                const d = storefrontRect({ ...at, ...door }, w, h);
                placeBox(view.door, d.x, d.y, d.w, d.h);
            }
            const r = storefrontRect(at, w, h);
            const edge = Math.max(3, h * 0.005);
            placeBox(view.wrapper, r.x + r.w / 2, r.y + r.h / 2, r.w, r.h);
            placeBox(view.border, -r.w / 2 - edge, -r.h / 2 - edge, r.w + edge * 2, r.h + edge * 2);
            placeBox(view.board, -r.w / 2, -r.h / 2, r.w, r.h);
            const size = Math.round(at.vertical ? r.w * 0.66 : r.h * 0.56);
            view.label.fontSize = size;
            view.label.lineHeight = Math.round(size * 1.15);
            const text = this.opts.t(at.name);
            view.label.string = at.vertical ? Array.from(text).join('\n') : text;
            view.label.enableWrapText = at.vertical;
            placeBox(view.label.node, -r.w / 2, -r.h / 2, r.w, r.h);
            // 打烊小牌：絕對座標換成招牌中心為原點的位置（wrapper 的原點在中心）
            const tag = closedTagRect(r, w, h, this.closedText());
            const cx = r.x + r.w / 2;
            const cy = r.y + r.h / 2;
            placeBox(view.plate, tag.rect.x - cx, tag.rect.y - cy, tag.rect.w, tag.rect.h);
            placeBox(view.plateLabel.node, 0, 0, tag.rect.w, tag.rect.h);
            view.plateLabel.fontSize = tag.fontPx;
            view.plateLabel.lineHeight = Math.round(tag.fontPx * 1.2);
            view.plateLabel.string = this.closedText();
            view.plate.active = view.closed;
        }
    }

    /** 打烊字：先用既有 t（四語鍵 life.sign.closed_tag）；沒有翻譯時用備用中文。 */
    private closedText(): string {
        const s = this.opts.t(CLOSED_KEY);
        return s === CLOSED_KEY ? '打烊' : s;
    }

    /** 目前看得到的招牌矩形（與父節點同座標），給泡泡避開用 */
    public signRects(): Rect[] {
        if (!this.layer.active) return [];
        return this.views.map(({ wrapper }) => {
            const s = wrapper.getComponent(UITransform)!.contentSize;
            return { x: wrapper.position.x - s.width / 2, y: wrapper.position.y - s.height / 2, w: s.width, h: s.height };
        });
    }

    private press(view: SignView, down: boolean): void {
        const s = down ? pressedScale(this.opts.cfg.style) : 1;
        view.wrapper.setScale(s, s, 1);
    }
}
