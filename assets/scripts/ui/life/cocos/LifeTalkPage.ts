// @spec-source → 出城逛逛 UX 第 1 批「和武將說話」（life-ux／橫式-5）；PROG-2-12395
/**
 * LifeTalkPage — 點街上的武將後進的說話頁（蓋滿全螢幕，不透出街景）
 *
 * 左立繪；右邊姓名、交情、台詞框，下面是能做的事（和武將說話、街上遇到的人共用）。
 * 只負責畫面：台詞、交情、送禮結果都由呼叫端給；文字也由呼叫端給（這裡不碰 i18n）。
 * 尺寸全用畫面比例。
 */
import { Color, Label, Node, resources, Sprite, SpriteFrame, Texture2D } from 'cc';
import { makeBox, makeLabel, newUiNode, placeBox } from './LifeUiKit';
import { LifeStreetTopBar } from './LifeStreetTopBar';
import { streetTopBarH, talkColumn } from '../LifePortraitLayout';

export interface TalkPageTexts {
    back: string;
    title: string;
    subtitle: string;
    name: string;
    /** 交情條前面的字；沒有交情條時不用給 */
    bondLabel?: string;
}

export interface TalkPageButton {
    name: string;
    title: string;
    sub: string;
    primary?: boolean;
    onTap: () => void;
}

export interface TalkPageOptions {
    texts: TalkPageTexts;
    /** 立繪候選路徑（前面優先），都沒有就只顯示文字 */
    portraitPaths: readonly string[];
    /** 交情條 0～1；null＝不顯示（沒名沒姓的路人） */
    bond: number | null;
    /** 交情條下面一行（例如離提親還差多少） */
    bondNote?: string;
    line: string;
    /** 一排兩顆，只放接好功能的鈕 */
    buttons: readonly TalkPageButton[];
    onBack: () => void;
}

export const LIFE_TALK_PAGE_NAME = 'LifeTalkPage';

export class LifeTalkPage {
    public readonly root: Node;
    private lineLabel!: Label;
    private bondFill: Node | null = null;
    private texture: Texture2D | null = null;

    public constructor(parent: Node, w: number, h: number, private readonly opts: TalkPageOptions) {
        this.root = newUiNode(LIFE_TALK_PAGE_NAME, parent);
        this.build(w, h);
    }

    public setLine(text: string): void {
        this.lineLabel.string = text;
    }

    public setBond(ratio: number): void {
        if (!this.bondFill) return;
        const k = Math.max(0, Math.min(1, ratio));
        this.bondFill.active = k > 0;
        this.bondFill.setScale(k, 1, 1);
    }

    public close(): void {
        this.texture?.decRef();
        this.texture = null;
        if (this.root.isValid) {
            this.root.removeFromParent();
            this.root.destroy();
        }
    }

    private build(w: number, h: number): void {
        const t = this.opts.texts;
        const left = -w / 2;
        const bg = makeBox(this.root, 'Bg', new Color(38, 28, 22, 255));
        placeBox(bg, left, -h / 2, w, h);
        for (const type of [Node.EventType.TOUCH_START, Node.EventType.TOUCH_END]) bg.on(type, () => undefined);

        this.loadPortrait(w, h);

        const bar = new LifeStreetTopBar(this.root, this.opts.onBack);
        bar.layout(w, h);
        // 說話時不顯示金錢
        bar.refresh({ back: t.back, title: t.title, subtitle: t.subtitle, money: '' });

        // 沒有立繪（街坊無全身圖）時文字欄置中，鈕間距加大
        const hasPortrait = this.opts.portraitPaths.some((p) => resources.getInfoWithPath(p, Texture2D) !== null);
        const col = talkColumn(w, hasPortrait);
        const x = col.x;
        const cw = col.cw;
        const bodyTop = h / 2 - streetTopBarH(w, h);
        this.text(this.root, 'Name', t.name, x, bodyTop - h * 0.11, cw * 0.25, h * 0.08, h * 0.06, new Color(255, 244, 214, 255), 'left');
        if (this.opts.bond !== null) {
            this.text(this.root, 'BondLabel', t.bondLabel ?? '', x + cw * 0.26, bodyTop - h * 0.1, cw * 0.14, h * 0.05, h * 0.034, new Color(255, 228, 160, 255), 'left');
            const bondWidth = cw * 0.3;
            const track = makeBox(this.root, 'BondTrack', new Color(20, 14, 10, 255));
            placeBox(track, x + cw * 0.41, bodyTop - h * 0.085, bondWidth, h * 0.022);
            this.bondFill = makeBox(this.root, 'BondFill', new Color(224, 170, 72, 255));
            placeBox(this.bondFill, x + cw * 0.41, bodyTop - h * 0.085, bondWidth, h * 0.022);
            this.setBond(this.opts.bond);
            if (this.opts.bondNote) {
                this.text(this.root, 'BondNote', this.opts.bondNote, x + cw * 0.26, bodyTop - h * 0.135, cw * 0.72, h * 0.042, h * 0.03, new Color(255, 228, 160, 255), 'left');
            }
        }

        const boxTop = bodyTop - h * 0.14;
        const boxH = h * 0.33;
        const border = makeBox(this.root, 'LineBorder', new Color(170, 132, 72, 255));
        placeBox(border, x - 4, boxTop - boxH - 4, cw + 8, boxH + 8);
        const paper = makeBox(this.root, 'LinePaper', new Color(255, 247, 228, 255));
        placeBox(paper, x, boxTop - boxH, cw, boxH);
        this.lineLabel = this.text(this.root, 'Line', this.opts.line, x + cw * 0.04, boxTop - boxH * 0.9, cw * 0.92, boxH * 0.8, h * 0.042, new Color(58, 38, 20, 255), 'left');
        this.lineLabel.enableWrapText = true;
        this.lineLabel.verticalAlign = Label.VerticalAlign.TOP;

        const by = boxTop - boxH - h * 0.03 - h * 0.15;
        const bw = (cw - col.gap) / 2;
        this.opts.buttons.forEach((b, n) => {
            const c = n % 2, row = Math.floor(n / 2);
            this.button(b.name, b.title, b.sub, x + c * (bw + col.gap), by - row * h * 0.165, bw, h * 0.15, !!b.primary, b.onTap);
        });
    }

    private loadPortrait(w: number, h: number): void {
        const path = this.opts.portraitPaths.find((p) => resources.getInfoWithPath(p, Texture2D) !== null);
        if (!path) return;
        const holder = newUiNode('Portrait', this.root);
        resources.load(path, Texture2D, (err, tex) => {
            if (err || !tex || !holder.isValid) return;
            tex.addRef();
            this.texture = tex;
            const frame = new SpriteFrame();
            frame.texture = tex;
            const sprite = holder.addComponent(Sprite);
            sprite.sizeMode = Sprite.SizeMode.CUSTOM;
            sprite.spriteFrame = frame;
            // 立繪靠左、貼底，高度不超過標題列以下
            const maxH = h - streetTopBarH(w, h);
            const k = Math.min(maxH / tex.height, (w * 0.4) / tex.width);
            placeBox(holder, -w / 2 + w * 0.22 - (tex.width * k) / 2, -h / 2, tex.width * k, tex.height * k);
        });
    }

    private text(parent: Node, name: string, value: string, x: number, y: number, w: number, h: number, size: number, color: Color, align: 'left' | 'center'): Label {
        const lb = makeLabel(parent, name, Math.round(size), color, align);
        lb.string = value;
        placeBox(lb.node, x, y, w, h);
        return lb;
    }

    private button(name: string, title: string, sub: string, x: number, y: number, w: number, h: number, primary: boolean, onTap: () => void): void {
        const btn = makeBox(this.root, name, primary ? new Color(232, 188, 92, 255) : new Color(78, 54, 38, 255));
        placeBox(btn, x, y, w, h);
        const ink = primary ? new Color(52, 32, 12, 255) : new Color(255, 240, 210, 255);
        this.text(btn, 'Title', title, 0, h * 0.42, w, h * 0.42, h * 0.27, ink, 'center');
        this.text(btn, 'Sub', sub, 0, h * 0.1, w, h * 0.28, h * 0.18, ink, 'center');
        btn.on(Node.EventType.TOUCH_END, onTap);
    }
}
