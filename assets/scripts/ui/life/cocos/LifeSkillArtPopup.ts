// @spec-source → 武將生活系統；PROG-2-11915
/**
 * LifeSkillArtPopup — 練習成功後在結算頁中央彈出的技能插圖卡（點一下關閉）
 *
 * 有圖就動態載入 life/skill-art/popups/<id> 並在關閉時 release；缺圖或載入失敗顯示文字徽章。
 * 節點只建一次，之後只換內容。
 */
import { Color, Label, Node, Sprite, SpriteFrame, UITransform, resources } from 'cc';
import { buildSkillArtPopup } from '../LifeSkillArtPopupModel';
import { fitLabel, makeBox, makeLabel, newUiNode, placeBox, setBoxColor } from './LifeUiKit';
import type { Translate } from './LifePanelView';

const C_CARD = new Color(34, 40, 58, 245);
const C_TEXT = new Color(245, 240, 225, 255);
const C_GOLD = new Color(255, 214, 120, 255);

export class LifeSkillArtPopup {
    private readonly root: Node;
    private readonly badgeBox: Node;
    private readonly badgeLb: Label;
    private readonly img: Sprite;
    private readonly nameLb: Label;
    private readonly subLb: Label;
    private path = '';
    private seq = 0;

    public constructor(parent: Node, private readonly t: Translate) {
        const pw = parent.getComponent(UITransform)?.width ?? 1280;
        const ph = parent.getComponent(UITransform)?.height ?? 720;
        const cw = Math.min(pw * 0.5, 420);
        const ch = Math.min(ph * 0.7, 480);
        this.root = makeBox(parent, 'SkillArtPopup', C_CARD);
        placeBox(this.root, (pw - cw) / 2, (ph - ch) / 2, cw, ch);
        const artSize = Math.min(cw * 0.8, ch * 0.6);
        const artHost = newUiNode('Art', this.root);
        placeBox(artHost, (cw - artSize) / 2, ch * 0.3, artSize, artSize);
        this.badgeBox = makeBox(artHost, 'Badge', new Color(54, 62, 84, 255));
        placeBox(this.badgeBox, 0, 0, artSize, artSize);
        this.badgeLb = makeLabel(this.badgeBox, 'Text', Math.round(artSize * 0.5), C_TEXT, 'center');
        fitLabel(this.badgeLb, artSize, artSize);
        const imgNode = newUiNode('Image', artHost);
        placeBox(imgNode, 0, 0, artSize, artSize);
        this.img = imgNode.addComponent(Sprite);
        this.img.sizeMode = Sprite.SizeMode.CUSTOM;
        imgNode.active = false;
        const nameBox = newUiNode('Name', this.root);
        placeBox(nameBox, 0, ch * 0.16, cw, ch * 0.12);
        this.nameLb = makeLabel(nameBox, 'Text', 34, C_TEXT, 'center');
        fitLabel(this.nameLb, cw, ch * 0.12);
        const subBox = newUiNode('Sub', this.root);
        placeBox(subBox, 0, ch * 0.04, cw, ch * 0.1);
        this.subLb = makeLabel(subBox, 'Text', 26, C_GOLD, 'center');
        fitLabel(this.subLb, cw, ch * 0.1);
        this.root.on(Node.EventType.TOUCH_END, () => this.hide());
        this.root.active = false;
    }

    public show(skillId: string, category: string, leveledUp: boolean): void {
        this.release();
        const seq = this.seq;
        const name = this.t(`life.skill.${skillId}`);
        const v = buildSkillArtPopup({ skillId, name, category, leveledUp });
        this.nameLb.string = name;
        this.subLb.string = v.subtitleKey ? this.t(v.subtitleKey) : '';
        this.badgeLb.string = v.badge.initial;
        this.badgeLb.color = new Color(v.badge.foreground.r, v.badge.foreground.g, v.badge.foreground.b, 255);
        setBoxColor(this.badgeBox, new Color(v.badge.background.r, v.badge.background.g, v.badge.background.b, 255));
        this.badgeBox.active = true;
        this.img.node.active = false;
        this.root.setSiblingIndex(this.root.parent ? this.root.parent.children.length - 1 : 0);
        this.root.active = true;
        const path = v.artPath;
        if (!path) return;
        resources.load(path, SpriteFrame, (err, sf) => {
            if (err || !sf) return;
            if (seq !== this.seq || !this.img.isValid) { resources.release(path, SpriteFrame); return; }
            this.path = path;
            this.img.spriteFrame = sf;
            this.img.node.active = true;
            this.badgeBox.active = false;
        });
    }

    public hide(): void {
        this.release();
        if (this.root.isValid) this.root.active = false;
    }

    private release(): void {
        this.seq++;
        if (this.img.isValid) this.img.spriteFrame = null;
        if (this.path) { resources.release(this.path, SpriteFrame); this.path = ''; }
    }
}
