// @spec-source → docs/ui-ux/ui-kit-interface.md (doc_other_4292)
/** UiSpeech — 人物說一句話或公告：頭像（或傳令圖示）、名字、帶尖角的半透明對話氣泡。點一下或時間到就收起。 */
import { Color, Graphics, Label, Mask, Node, Sprite, SpriteFrame, Tween, tween, UITransform } from 'cc';
import { MaterialPlate } from '../components/MaterialPlate';
import { UI_KIT } from './UiKitLogic';
import { UI_WHITE, uiInk, uiLabel, uiLifetime, uiMaterial, uiNode, uiPlace, uiPress, uiPx, uiString, uiWrite } from './UiKitNodes';
import type { UiText } from './UiKitTypes';

export interface UiSpeechView {
    /** 不給就是公告：畫傳令圖示、不顯示名字 */
    name?: UiText;
    text: UiText;
    /** 幾秒後自己收起；不給就等玩家點 */
    seconds?: number;
}

/** 頭像由畫面決定去哪裡拿；回傳 null 就用寫名字的暫代像 */
export type UiSpeechFace = () => Promise<SpriteFrame | null>;

export interface UiSpeechHandle {
    readonly node: Node;
    /** x、y＝整組左上角；回傳用掉的高度 */
    place(x: number, y: number, width: number): number;
    destroy(): void;
}

const FACE = 46;
const TAG = 20;
const GLAZE = new Color(47, 127, 168, 255);
const RIM = new Color(214, 178, 104, 255);

/** 傳令喇叭：原點在圖示中心，r＝圓像半徑 */
function drawHerald(g: Graphics, r: number): void {
    const at = (x: number, y: number): [number, number] => [x * r, y * r];
    g.fillColor = UI_WHITE;
    g.roundRect(...at(-0.5, -0.16), 0.24 * r, 0.32 * r, 0.06 * r);
    g.fill();
    g.moveTo(...at(-0.2, 0.16));
    g.lineTo(...at(0.22, 0.42));
    g.lineTo(...at(0.22, -0.42));
    g.lineTo(...at(-0.2, -0.16));
    g.close();
    g.fill();
    g.moveTo(...at(-0.4, -0.22));
    g.lineTo(...at(-0.2, -0.22));
    g.lineTo(...at(-0.12, -0.52));
    g.lineTo(...at(-0.32, -0.52));
    g.close();
    g.fill();
    g.strokeColor = UI_WHITE;
    g.lineWidth = 0.09 * r;
    for (const [y, far] of [[0, 0.62], [0.26, 0.56], [-0.26, 0.56]]) {
        g.moveTo(...at(0.38, y * 0.8));
        g.lineTo(...at(far, y * 1.35));
    }
    g.stroke();
}

/** 內文大概幾行；全形算一格、半形算半格 */
export function speechLines(text: string, columns: number): number {
    const cells = Array.from(text).reduce((sum, ch) => sum + (ch.charCodeAt(0) < 0x2e80 ? 0.55 : 1), 0);
    return Math.max(1, Math.min(4, Math.ceil(cells / Math.max(1, columns))));
}

/** 「說話的人：內容」拆成兩段；沒有冒號就整句當內容 */
export function splitSpeaker(message: string): { name: string; line: string } {
    const hit = /^([^：:]{1,16})[：:]\s*([\s\S]+)$/.exec(message);
    return hit ? { name: hit[1], line: hit[2] } : { name: '', line: message };
}

export function mountUiSpeech(parent: Node, view: UiSpeechView, face: UiSpeechFace | null, onClose: () => void): UiSpeechHandle {
    const node = uiNode(parent, 'UiSpeech');
    const bubble = uiNode(node, 'Bubble');
    const body = uiLabel(bubble, 'Text');
    const rim = uiNode(node, 'Rim').addComponent(Graphics);
    const clip = uiNode(node, 'Face');
    const mask = clip.addComponent(Mask);
    mask.type = Mask.Type.GRAPHICS_ELLIPSE;
    const art = uiNode(clip, 'Art').addComponent(Sprite);
    art.sizeMode = Sprite.SizeMode.CUSTOM;
    art.node.active = false;
    const stand: Label = uiLabel(node, 'StandIn');
    const tag = uiNode(node, 'Tag');
    const name = uiLabel(tag, 'Name');

    let left = 0;
    let top = 0;
    let width = 0;
    let alive = true;

    const draw = (): number => {
        if (!alive || !node.isValid || width <= 0) return 0;
        const px = uiPx;
        const who = view.name ? uiString(view.name) : '';
        const text = uiString(view.text);
        const faceW = px(FACE + 8);
        const tailW = px(9);
        const w = width - faceW - tailW;
        const h = Math.max(px(FACE), px(18) + speechLines(text, (w - px(24)) / px(UI_KIT.bodyFont)) * px(UI_KIT.bodyFont * 1.3));
        const total = Math.max(h, px(who ? FACE + TAG : FACE));
        uiPlace(node, { x: left + width / 2, y: top - total / 2, w: width, h: total });

        const fx = -width / 2 + faceW / 2;
        const fy = total / 2 - px(FACE / 2);
        uiPlace(bubble, { x: width / 2 - w / 2, y: total / 2 - h / 2, w, h });
        uiWrite(body, text, { x: 0, y: 0, w: w - px(24), h: h - px(12) }, UI_KIT.bodyFont, true);
        body.horizontalAlign = Label.HorizontalAlign.LEFT;
        MaterialPlate.attach(bubble, { kind: 'bubble', material: uiMaterial(node), tail: { y: h / 2 - px(FACE / 2), size: tailW } });
        uiInk(body, uiMaterial(node), false);

        rim.clear();
        rim.node.setPosition(fx, fy, 0);
        rim.fillColor = GLAZE;
        rim.circle(0, 0, px(FACE / 2));
        rim.fill();
        rim.strokeColor = RIM;
        rim.lineWidth = px(2);
        rim.circle(0, 0, px(FACE / 2 - 1));
        rim.stroke();
        if (!who && !art.node.active) drawHerald(rim, px(FACE / 2));
        uiPlace(clip, { x: fx, y: fy, w: px(FACE - 4), h: px(FACE - 4) });
        fitFace();
        // 沒有圖時寫名字的末一字，看得出是誰
        stand.node.active = !art.node.active && who.length > 0;
        uiWrite(stand, Array.from(who).slice(-1).join(''), { x: fx, y: fy, w: px(FACE - 8), h: px(FACE - 8) }, 20);
        stand.color = UI_WHITE;
        stand.isBold = true;

        tag.active = who.length > 0;
        uiPlace(tag, { x: fx, y: fy - px(FACE / 2 + TAG / 2 - 3), w: faceW, h: px(TAG) });
        uiWrite(name, who, { x: 0, y: 0, w: faceW - px(6), h: px(TAG) }, UI_KIT.tagFont);
        MaterialPlate.attach(tag, { kind: 'info', material: uiMaterial(node) });
        uiInk(name, uiMaterial(node));
        return total;
    };

    const fitFace = (): void => {
        const box = clip.getComponent(UITransform);
        const size = art.spriteFrame?.originalSize;
        if (!box || !size || size.width <= 0) return;
        const k = Math.max(box.width / size.width, box.height / size.height);
        // 頭像多半是半身：對齊上緣才看得到臉
        uiPlace(art.node, { x: 0, y: box.height / 2 - (size.height * k) / 2, w: size.width * k, h: size.height * k });
    };

    const timer = { t: 0 };
    const destroy = uiLifetime(parent, node, () => { draw(); }, () => { alive = false; Tween.stopAllByTarget(timer); });
    const close = (): void => { if (!alive) return; destroy(); onClose(); };
    uiPress(node, { tap: close, longPress: () => undefined, wantsLongPress: () => false, stopPropagation: true });
    if (view.seconds) tween(timer).delay(view.seconds).call(close).start();
    void face?.().then((frame) => {
        if (!alive || !frame) return;
        art.spriteFrame = frame;
        art.node.active = true;
        draw();
    }).catch(() => undefined);

    return {
        node, destroy,
        place: (x, y, nextWidth) => { left = x; top = y; width = nextWidth; return draw(); },
    };
}
