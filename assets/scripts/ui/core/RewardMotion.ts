/**
 * RewardMotion — the reward reveal rhythm first built for the mission report, shared with the
 * reward screen so both pop, glow and count in the same way.
 */
import { Graphics, Node, Tween, tween, Vec3 } from 'cc';

/** Seconds before the first reward pops, and between rewards */
export const GAIN_AT = 1.2;
export const GAIN_STEP = 0.42;

/** Scale from `from` to `peak`, then settle back to 1 */
export function popNode(node: Node, from: number, peak: number): void {
    Tween.stopAllByTarget(node);
    node.setScale(from, from, 1);
    tween(node).to(0.16, { scale: new Vec3(peak, peak, 1) }, { easing: 'quadOut' }).to(0.14, { scale: new Vec3(1, 1, 1) }).start();
}

/** Layered glow behind a freshly popped reward; `flash` must already be placed over it */
export function flashGlow(flash: Node, w: number, h: number, paint: (g: Graphics) => void): void {
    const g = flash.getComponent(Graphics)!;
    flash.active = true;
    g.clear();
    paint(g);
    for (const pad of [12, 22, 32, 42]) {
        g.roundRect(-w / 2 - pad, -h / 2 - pad, w + pad * 2, h + pad * 2, 22 + pad);
        g.fill();
    }
    Tween.stopAllByTarget(flash);
    flash.setScale(1.06, 1.06, 1);
    tween(flash).delay(0.12).to(GAIN_STEP - 0.14, { scale: new Vec3(0.7, 0.7, 1) }).call(() => { flash.active = false; }).start();
}
