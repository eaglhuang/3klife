/**
 * GachaTenPortraitFx — thin cc view extras of the portrait ten-pull result: light rays behind the
 * hero, a reveal flash that one tap skips, and the two-button confirm card.
 * Texts and rules come from core/systems/GachaTenPortraitModel.
 */
import { BlockInputEvents, Color, Graphics, Label, Node, Sprite, SpriteFrame, Tween, tween, UIOpacity, UITransform, Vec3 } from 'cc';
import type { GachaTenConfirm, GachaTenConfirmSide } from '../../core/systems/GachaTenPortraitModel';

const GOLD_LIGHT = new Color(255, 226, 140, 255);
const SILVER_LIGHT = new Color(224, 236, 255, 255);
const RAYS_NODE = 'HeroRays';
const RAY_COUNT = 16;
const RAY_RADIUS = 760;
const REVEAL_SECONDS = 0.7;
/** Larger than any screen in design units, so shades need no resize handling */
const COVER = 6000;

function child(parent: Node, name: string, w = 0, h = 0, x = 0, y = 0): Node {
    const node = new Node(name);
    node.layer = parent.layer;
    node.addComponent(UITransform).setContentSize(w, h);
    node.setPosition(x, y, 0);
    parent.addChild(node);
    return node;
}

function tint(color: Color, alpha: number): Color {
    return new Color(color.r, color.g, color.b, alpha);
}

/** One rays node per showcase, centred on the hero portrait and drawn below everything else */
export function drawHeroRays(showcase: Node, hero: Node, plain: boolean): Node {
    const rays = showcase.getChildByName(RAYS_NODE) ?? child(showcase, RAYS_NODE);
    rays.setSiblingIndex(0);
    rays.setPosition(hero.position);
    const g = rays.getComponent(Graphics) ?? rays.addComponent(Graphics);
    const color = plain ? SILVER_LIGHT : GOLD_LIGHT;
    g.clear();
    const step = Math.PI * 2 / RAY_COUNT;
    g.fillColor = tint(color, 30);
    for (let i = 0; i < RAY_COUNT; i += 1) {
        const from = i * step;
        const to = from + step * 0.45;
        g.moveTo(0, 0);
        g.lineTo(Math.cos(from) * RAY_RADIUS, Math.sin(from) * RAY_RADIUS);
        g.lineTo(Math.cos(to) * RAY_RADIUS, Math.sin(to) * RAY_RADIUS);
        g.close();
    }
    g.fill();
    g.fillColor = tint(color, 16);
    for (const radius of [420, 320, 220]) {
        g.circle(0, 0, radius);
        g.fill();
    }
    return rays;
}

/** Flash in the light's colour while the rays open; a tap anywhere jumps to the end state */
export function playReveal(screen: Node, rays: Node, plain: boolean): void {
    screen.getChildByName('RevealFlash')?.destroy();
    const overlay = child(screen, 'RevealFlash', COVER, COVER);
    overlay.addComponent(BlockInputEvents);
    const g = overlay.addComponent(Graphics);
    g.fillColor = tint(plain ? SILVER_LIGHT : GOLD_LIGHT, 215);
    g.rect(-COVER / 2, -COVER / 2, COVER, COVER);
    g.fill();
    const opacity = overlay.addComponent(UIOpacity);
    const finish = (): void => {
        Tween.stopAllByTarget(opacity);
        if (rays.isValid) {
            Tween.stopAllByTarget(rays);
            rays.setScale(1, 1, 1);
        }
        if (overlay.isValid) overlay.destroy();
    };
    overlay.on(Node.EventType.TOUCH_END, finish);
    rays.setScale(0.3, 0.3, 1);
    tween(rays).to(REVEAL_SECONDS, { scale: new Vec3(1, 1, 1) }, { easing: 'quadOut' }).start();
    tween(opacity).delay(0.12).to(REVEAL_SECONDS - 0.12, { opacity: 0 }).call(finish).start();
}

function box(node: Node, w: number, h: number, radius: number, fill: Color, edge: Color): void {
    const g = node.addComponent(Graphics);
    g.fillColor = fill;
    g.strokeColor = edge;
    g.lineWidth = 6;
    g.roundRect(-w / 2, -h / 2, w, h, radius);
    g.fill();
    g.stroke();
}

function text(parent: Node, value: string, size: number, color: Color, y: number, width: number, x = 0): void {
    const label = child(parent, 'Text', width, size * 1.4, x, y).addComponent(Label);
    label.string = value;
    label.fontSize = size;
    label.lineHeight = Math.round(size * 1.3);
    label.isBold = true;
    label.color = color;
    label.horizontalAlign = Label.HorizontalAlign.CENTER;
    label.verticalAlign = Label.VerticalAlign.CENTER;
    label.overflow = Label.Overflow.SHRINK;
}

/** Tick or cross drawn with lines, so no icon asset or glyph is needed */
function mark(parent: Node, yes: boolean, x: number, y: number): void {
    const node = child(parent, 'Mark', 96, 96, x, y);
    const g = node.addComponent(Graphics);
    g.fillColor = yes ? new Color(28, 138, 96, 255) : new Color(150, 34, 56, 255);
    g.strokeColor = Color.WHITE;
    g.lineWidth = 6;
    g.circle(0, 0, 46);
    g.fill();
    g.stroke();
    g.lineWidth = 12;
    if (yes) {
        g.moveTo(-22, 0);
        g.lineTo(-6, -17);
        g.lineTo(23, 17);
    } else {
        g.moveTo(-17, -17);
        g.lineTo(17, 17);
        g.moveTo(-17, 17);
        g.lineTo(17, -17);
    }
    g.stroke();
}

export interface GachaTenDialogOptions {
    readonly model: GachaTenConfirm;
    /** Face shown on the left side; the right side shows a question mark */
    readonly face: Promise<SpriteFrame | null>;
    readonly onYes: () => void;
}

/** Card with two big buttons. Returns its node; it removes itself on the first button tap. */
export function openTenConfirm(screen: Node, options: GachaTenDialogOptions): Node {
    const { model } = options;
    const root = child(screen, 'TenConfirm', COVER, COVER);
    root.addComponent(BlockInputEvents);
    const shade = root.addComponent(Graphics);
    shade.fillColor = new Color(4, 10, 34, 205);
    shade.rect(-COVER / 2, -COVER / 2, COVER, COVER);
    shade.fill();

    const gold = new Color(228, 201, 140, 255);
    const soft = new Color(200, 220, 255, 255);
    const card = child(root, 'Card', 1000, 1160);
    box(card, 1000, 1160, 48, new Color(30, 66, 150, 255), gold);
    text(card, model.title, 68, Color.WHITE, 480, 900);
    text(card, model.message, 44, Color.WHITE, 366, 920);
    if (model.warning) text(card, model.warning, 34, soft, 298, 920);
    if (model.foot) text(card, model.foot, 32, soft, -512, 900);

    let done = false;
    const side = (view: GachaTenConfirmSide, yes: boolean, x: number): Node => {
        const panel = child(card, yes ? 'Yes' : 'No', 450, 690, x, -110);
        box(panel, 450, 690, 32, new Color(22, 48, 112, 255), yes ? new Color(120, 165, 235, 255) : gold);
        const picture = child(panel, 'Picture', 280, 280, 0, 165);
        box(picture, 280, 280, 36, new Color(36, 78, 170, 255), soft);
        mark(panel, yes, 130, 40);
        text(panel, view.caption, 36, Color.WHITE, -100, 420);
        const button = child(panel, 'Button', 400, 160, 0, -235);
        box(button, 400, 160, 40, yes ? new Color(46, 104, 214, 255) : gold, Color.WHITE);
        text(button, view.button, 52, yes ? Color.WHITE : new Color(70, 46, 12, 255), 0, 370);
        button.on(Node.EventType.TOUCH_END, () => {
            if (done) return;
            done = true;
            root.destroy();
            if (yes) options.onYes();
        });
        return picture;
    };
    const keep = side(model.no, false, -240);
    const other = side(model.yes, true, 240);
    text(other, '?', 150, soft, 0, 200);
    const face = child(keep, 'Face', 250, 250);
    void options.face.then((frame) => {
        if (!frame || !face.isValid) return;
        const sprite = face.addComponent(Sprite);
        sprite.sizeMode = Sprite.SizeMode.CUSTOM;
        sprite.spriteFrame = frame;
        face.getComponent(UITransform)!.setContentSize(250, 250);
    }).catch(() => undefined);
    return root;
}
