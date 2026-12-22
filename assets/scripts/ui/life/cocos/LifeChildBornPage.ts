// @spec-source → 第 5 批 UX「婚事：孩子出生」07（antigravity-1217/redraw）；PROG-2-12429
/**
 * LifeChildBornPage — 孩子出生、取名字（橫直屏）
 * 只管畫面；能不能用這個名字由 host.confirm 決定。大廳接線另一張卡做。
 */
import { Color, EditBox, Node, resources, Sprite, SpriteFrame, Texture2D, UIOpacity } from 'cc';
import { makeBox, newUiNode, placeBox, holdTexture } from './LifeUiKit';
import { streetTopBarH } from '../LifePortraitLayout';
import { LifePageBase, C_CARD, C_EDGE, C_PAPER, C_TEXT, C_SUB, C_TITLE, C_INK } from './LifePageBase';
import { CHILD_NAME_MAX, ChildNameError } from '../../../core/systems/ChildNaming';
import { coupleExchange, LineRotator, type CoupleExchange } from '../../../core/dialogue/AntigravityLines';
import type { Translate } from './LifePanelView';

export interface ChildBornHost {
    t: Translate;
    gender: string | undefined;
    waitedSeasons: number;
    speakerName: string;
    /** 另一半的立繪候選路徑（resources 底下的 texture），第一個存在的拿來用 */
    portraitPaths: readonly string[];
    suggest: (turn: number) => string;
    confirm: (name: string) => Promise<{ ok: boolean; reason?: ChildNameError | 'notFound' }>;
    onClose: () => void;
}

const ERRORS: Record<ChildNameError | 'notFound', string> = {
    tooShort: '名字太短了', tooLong: '名字太長了', surname: '要跟著爹或娘的姓', blocked: '換個字吧', notFound: '這個名字已經定下來了',
};

export class LifeChildBornPage extends LifePageBase {
    private name: string;
    private turn = 0;
    private error = '';
    private busy = false;
    /** 夫妻一問一答（孩子出生）；同一頁只抽一次，重畫不換句 */
    private pair: CoupleExchange | null = null;

    private constructor(parent: Node, w: number, h: number, private readonly host: ChildBornHost) {
        super(parent, 'LifeChildBornPage', w, h, host.t);
        this.name = host.suggest(0);
        this.render();
    }

    public static open(parent: Node, w: number, h: number, host: ChildBornHost): LifeChildBornPage {
        return new LifeChildBornPage(parent, w, h, host);
    }

    public close(): void {
        this.destroyPage();
        this.host.onClose();
    }

    private render(): void {
        if (!this.root.isValid) return;
        this.content?.destroy();
        this.content = newUiNode('Content', this.root);
        const { w, h } = this;
        const portrait = h > w;
        const girl = this.host.gender === '女';
        const top = h / 2 - streetTopBarH(w, h);

        this.art('Room', 'life/scenes/home_nursery/texture', -w / 2, -h / 2, w, top + h / 2, true, 120);
        const stand = portrait ? { x: -w / 2, y: -h * 0.02, w, h: top + h * 0.02 } : { x: -w / 2, y: -h / 2, w: w * 0.44, h: top + h / 2 };
        const path = this.host.portraitPaths.find((p) => resources.getInfoWithPath(p, Texture2D) !== null);
        if (path) this.art('Parent', path, stand.x, stand.y, stand.w, stand.h, false, 255);

        this.topBar(`‹ ${this.tr('life.child.page.back', '回家中')}`, this.tr('life.child.page.title', '孩子出生了'),
            this.tr(girl ? 'life.child.page.sub_girl' : 'life.child.page.sub_boy', girl ? '等了 {0} 季，是個女孩' : '等了 {0} 季，是個男孩', String(this.host.waitedSeasons)),
            () => this.close());

        const gap = Math.min(w, h) * 0.025;
        const cw = portrait ? w - gap * 2 : w * 0.48;
        const x = portrait ? -w / 2 + gap : w / 2 - cw - gap;
        const btnH = portrait ? h * 0.085 : h * 0.13;
        const nameH = portrait ? h * 0.17 : h * 0.24;
        const sayH = portrait ? h * 0.14 : h * 0.21;
        const btnY = -h / 2 + gap;
        const nameY = btnY + btnH + gap * (portrait ? 1 : 3);
        const sayY = nameY + nameH + gap * 2;

        this.box('Say', x, sayY, cw, sayH, C_PAPER, C_EDGE);
        this.text('Who', this.host.speakerName, x + gap, sayY + sayH * 0.66, cw - gap * 2, sayH * 0.26, sayH * 0.19, C_INK, 'left');
        const pair = this.pair ??= coupleExchange('birth', new LineRotator(), undefined, undefined,
            (k: string) => { const s = this.host.t(k); return s && s !== k ? s : undefined; });
        this.text('Line1', `${pair.a.speaker}：${pair.a.text}`,
            x + gap, sayY + sayH * 0.38, cw - gap * 2, sayH * 0.22, sayH * 0.15, C_INK, 'left');
        this.text('Line2', `${pair.b.speaker}：${pair.b.text}`,
            x + gap, sayY + sayH * 0.12, cw - gap * 2, sayH * 0.22, sayH * 0.15, C_INK, 'left');

        this.box('NameCard', x, nameY, cw, nameH, C_CARD, C_EDGE);
        this.text('Hint', this.tr('life.child.page.hint', '孩子的名字（2 到 4 個字）'), x + gap, nameY + nameH * 0.68, cw - gap * 2, nameH * 0.24, nameH * 0.14, C_SUB, 'left');
        const swapW = cw * 0.2;
        const inputW = cw - swapW - gap * 3;
        const inputH = nameH * 0.44;
        const inputY = nameY + nameH * 0.2;
        this.input(x + gap, inputY, inputW, inputH);
        this.button('Swap', this.tr('life.child.page.swap', '換一個'), x + gap * 2 + inputW, inputY, swapW, inputH, false, () => {
            this.turn += 1;
            this.name = this.host.suggest(this.turn);
            this.error = '';
            this.render();
        });
        if (this.error) this.text('Error', this.error, x + gap, nameY, cw - gap * 2, nameH * 0.18, nameH * 0.12, C_TITLE, 'left');

        this.button('Ok', this.tr('life.child.page.ok', '就叫這個名字'), x, btnY, cw, btnH, true, () => { void this.submit(); });
    }

    private async submit(): Promise<void> {
        if (this.busy) return;
        this.busy = true;
        const result = await this.host.confirm(this.name);
        this.busy = false;
        if (!this.root.isValid) return;
        if (result.ok) { this.close(); return; }
        const reason = result.reason ?? 'blocked';
        this.error = this.tr(`life.child.page.err_${reason}`, ERRORS[reason]);
        this.render();
    }

    private input(x: number, y: number, w: number, h: number): void {
        const holder = this.box('Input', x, y, w, h, C_PAPER, C_EDGE);
        const label = this.text('Typed', this.name, x + h * 0.25, y, w - h * 0.5, h, h * 0.5, C_INK, 'left');
        // EditBox 照自己的座標擺文字，文字節點要掛在它底下
        label.node.parent = holder;
        placeBox(label.node, h * 0.25, 0, w - h * 0.5, h);
        const edit = holder.addComponent(EditBox);
        // EditBox 會自建兩個文字節點（預設字 "Label"）；改用自己的
        holder.getChildByName('TEXT_LABEL')?.destroy();
        holder.getChildByName('PLACEHOLDER_LABEL')?.destroy();
        edit.textLabel = label;
        edit.maxLength = CHILD_NAME_MAX;
        edit.string = this.name;
        holder.on(EditBox.EventType.TEXT_CHANGED, (eb: EditBox) => { this.name = eb.string; });
    }

    /** cover＝填滿（超出的不裁，底圖用）；否則等比塞進框裡、靠下（立繪用） */
    private art(name: string, path: string, x: number, y: number, w: number, h: number, cover: boolean, opacity: number): void {
        const holder = newUiNode(name, this.content);
        placeBox(holder, x, y, w, h);
        resources.load(path, Texture2D, (err, tex) => {
            if (err || !tex || !holder.isValid) return;
            holdTexture(holder, tex);
            const k = cover ? Math.max(w / tex.width, h / tex.height) : Math.min(w / tex.width, h / tex.height);
            const pic = makeBox(holder, 'Img', new Color(255, 255, 255, 255));
            const pw = tex.width * k;
            const ph = tex.height * k;
            placeBox(pic, (w - pw) / 2, cover ? (h - ph) / 2 : 0, pw, ph);
            const frame = new SpriteFrame();
            frame.texture = tex;
            const sp = pic.getComponent(Sprite)!;
            sp.spriteFrame = frame;
            pic.addComponent(UIOpacity).opacity = opacity;
        });
    }
}
