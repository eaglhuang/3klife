// @spec-source → 見 docs/cross-reference-index.md
/** PortraitPageKit — shared look of the portrait premium pages (royal blue glaze, gold rim, safe area). */
import { Color, Node, Sprite, SpriteFrame, sys, UITransform, view, Widget } from 'cc';
import { GradientBackground } from '../components/GradientBackground';
import { computeSafeInsets } from '../../shared/cutin/cutinSupport';
import { hidePremiumBackground } from './PremiumPageSkin';

const GLAZE = 'PortraitGlaze';
const ART = 'PortraitArt';

/** Safe-area height at the top and bottom, in design units. */
export function portraitSafeInsets(): { top: number; bottom: number } {
    const { top, bottom } = computeSafeInsets(view.getVisibleSize(), sys.getSafeAreaRect?.() ?? null);
    return { top, bottom };
}

function fillChild(parent: Node, name: string): Node {
    let child = parent.getChildByName(name);
    if (!child) {
        child = new Node(name);
        child.layer = parent.layer;
        child.addComponent(UITransform);
        const widget = child.addComponent(Widget);
        widget.isAlignTop = widget.isAlignBottom = widget.isAlignLeft = widget.isAlignRight = true;
        widget.top = widget.bottom = widget.left = widget.right = 0;
        parent.addChild(child);
        child.setSiblingIndex(0);
        widget.updateAlignment();
    }
    return child;
}

/** Full-page royal blue backdrop. */
export function paintPortraitBackdrop(node: Node): void {
    hidePremiumBackground(node);
    const glaze = fillChild(node, GLAZE);
    if (glaze.getComponent(GradientBackground)) return;
    glaze.addComponent(GradientBackground).setRadialGradient([
        { offset: 0, color: new Color(48, 98, 196, 255) },
        { offset: 0.55, color: new Color(20, 45, 108, 255) },
        { offset: 1, color: new Color(9, 20, 56, 255) },
    ], { center: { x: 0.5, y: 0.3 }, radius: { x: 0.9, y: 0.7 } });
}

/** Rounded glaze box with a titanium-gold rim behind a node's children. */
export function paintPortraitBox(node: Node): void {
    hidePremiumBackground(node);
    const glaze = fillChild(node, GLAZE);
    if (glaze.getComponent(GradientBackground)) return;
    glaze.addComponent(GradientBackground).setLinearGradient(180, [
        { offset: 0, color: new Color(30, 62, 138, 255) },
        { offset: 1, color: new Color(12, 28, 76, 255) },
    ], { cornerRadius: 28, borderWidth: 4, borderColor: new Color(217, 190, 128, 255) });
}

/** Draws `frame` as large as fits inside `host` without stretching; null clears it. */
export function showContainedArt(host: Node, frame: SpriteFrame | null): void {
    host.getComponent(Widget)?.updateAlignment();
    let art = host.getChildByName(ART);
    if (!art) {
        art = new Node(ART);
        art.layer = host.layer;
        art.addComponent(UITransform);
        const sprite = art.addComponent(Sprite);
        sprite.sizeMode = Sprite.SizeMode.CUSTOM;
        sprite.trim = false;
        host.addChild(art);
    }
    art.getComponent(Sprite)!.spriteFrame = frame;
    const box = host.getComponent(UITransform);
    if (!frame || !box) return;
    const size = frame.originalSize;
    const scale = Math.min(box.width / size.width, box.height / size.height);
    art.getComponent(UITransform)!.setContentSize(size.width * scale, size.height * scale);
}
