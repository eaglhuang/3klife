/**
 * LifeRingAct — 當場演出（獨立元件）。
 * 玩家對武將：淡色雙人剪影（看不出是誰）疊在對方大頭上方；武將對武將：兩顆大頭互相靠近輕晃，上方動作示意圖。
 */
import { Color, Graphics, Node, Tween, tween, UITransform, Vec3 } from 'cc';
import { uiLabel, uiNode, uiWrite } from '../../kit/UiKitNodes';
import type { RingActionId } from '../LifeRingMenuModel';
import { paintRingIcon } from './LifeRingIcons';

const SHADE = new Color(60, 90, 110, 120);
const GLAZE = new Color(248, 250, 248, 230);
const GOLD = new Color(190, 154, 90, 255);
const INK = new Color(23, 68, 90, 255);
const HEART = new Color(224, 82, 110, 255);
/** 整段約 2.6 秒，點一下直接收尾 */
const MEET_SEC = 0.5;
const HOLD_SEC = 2.1;

/** 兩人最後的間距（半身寬倍數）、手臂抬高（身高倍數）與伸出長度；bow＝彎腰角度 */
interface Pose { gap: number; armY: number; reach: number; bow?: number }
const POSES: Readonly<Partial<Record<RingActionId, Pose>>> = {
    hug: { gap: 0.55, armY: 0.55, reach: 1.5 },
    handshake: { gap: 1.25, armY: 0.42, reach: 1.25 },
    highfive: { gap: 1.2, armY: 0.95, reach: 1.2 },
    pat: { gap: 0.95, armY: 0.9, reach: 1.1 },
    greet: { gap: 1.6, armY: 0.9, reach: 0.7 },
    apologize: { gap: 1.5, armY: 0.45, reach: 0.6, bow: 30 },
    ask: { gap: 1.5, armY: 0.5, reach: 0.6, bow: 14 },
    glare: { gap: 1.8, armY: 0.35, reach: 0.3 },
};
const PLAIN: Pose = { gap: 1.4, armY: 0.4, reach: 0.5 };

/** s＝半身寬；side -1 左、1 右 */
function silhouette(parent: Node, side: -1 | 1, s: number, pose: Pose): Node {
    const n = uiNode(parent, side < 0 ? 'ShadeL' : 'ShadeR');
    const g = n.addComponent(Graphics);
    const h = s * 2.6;
    g.fillColor = SHADE;
    g.circle(0, h * 0.82, s * 0.45);
    g.fill();
    g.ellipse(0, h * 0.32, s * 0.55, h * 0.34);
    g.fill();
    g.strokeColor = SHADE;
    g.lineWidth = s * 0.26;
    g.lineCap = Graphics.LineCap.ROUND;
    g.moveTo(0, h * 0.5);
    g.lineTo(-side * s * pose.reach, h * pose.armY);
    g.stroke();
    return n;
}

export interface RingActHandle { readonly root: Node; skip(): void; close(): void }

export interface RingActOptions {
    parent: Node;
    /** 對方頭頂（parent 座標） */
    x: number;
    y: number;
    unit: number;
    action: RingActionId;
    /** 交情變化；0 或沒給不跳愛心 */
    delta?: number;
    onDone: () => void;
}

/** 玩家對武將 */
export function playRingAct(o: RingActOptions): RingActHandle {
    const root = uiNode(o.parent, 'LifeRingAct');
    root.setPosition(o.x, o.y, 0);
    const pose = POSES[o.action] ?? PLAIN;
    const s = 18 * o.unit;
    ([-1, 1] as const).forEach((side) => {
        const n = silhouette(root, side, s, pose);
        n.setPosition(side * s * 3, 0, 0);
        const at = new Vec3(side * s * pose.gap * 0.7, 0, 0);
        const t = tween(n).to(MEET_SEC, { position: at }, { easing: 'sineOut' });
        if (pose.bow && side < 0) t.to(0.35, { angle: -pose.bow }).to(0.35, { angle: 0 });
        else t.to(0.18, { position: new Vec3(at.x, 5 * o.unit, 0) }).to(0.18, { position: at }).to(0.18, { position: new Vec3(at.x, 3 * o.unit, 0) }).to(0.18, { position: at });
        t.start();
    });
    if (o.delta) {
        const heart = uiNode(root, 'Heart');
        heart.setPosition(s * 2.8, s * 2, 0);
        const g = heart.addComponent(Graphics);
        const r = 7 * o.unit;
        g.fillColor = HEART;
        g.circle(-r * 0.7, r * 0.4, r * 0.8);
        g.circle(r * 0.7, r * 0.4, r * 0.8);
        g.fill();
        g.moveTo(-r * 1.4, r * 0.1);
        g.lineTo(0, -r * 1.3);
        g.lineTo(r * 1.4, r * 0.1);
        g.close();
        g.fill();
        const num = uiLabel(heart, 'Delta');
        uiWrite(num, `${o.delta > 0 ? '+' : ''}${o.delta}`, { x: r * 3.4, y: 0, w: r * 4, h: r * 3 }, 16);
        num.color = HEART;
        num.isBold = true;
        heart.setScale(0, 0, 1);
        tween(heart).delay(MEET_SEC).to(0.25, { scale: new Vec3(1, 1, 1) }, { easing: 'backOut' }).by(1, { position: new Vec3(0, 14 * o.unit, 0) }).start();
    }
    let done = false;
    const timer = { t: 0 };
    const close = (): void => {
        done = true;
        Tween.stopAllByTarget(timer);
        if (root.isValid) root.destroy();
    };
    const finish = (): void => {
        if (done) return;
        close();
        o.onDone();
    };
    tween(timer).delay(MEET_SEC + HOLD_SEC).call(finish).start();
    return { root, skip: finish, close };
}

/** 武將對武將：a、b 同一父層的大頭節點；演完各回原位。大街目前沒有觸發點，只留接口 */
export function playDuoHeads(a: Node, b: Node, action: RingActionId, unit: number): void {
    const home = [a.position.clone(), b.position.clone()];
    const mid = home[0].clone().add(home[1]).multiplyScalar(0.5);
    [a, b].forEach((n, i) => {
        const near = home[i].clone().lerp(mid, 0.45);
        tween(n).to(MEET_SEC, { position: near }).to(0.2, { angle: i ? 8 : -8 }).to(0.2, { angle: i ? -8 : 8 }).to(0.2, { angle: 0 })
            .delay(0.8).to(MEET_SEC, { position: home[i] }).start();
    });
    const badge = uiNode(a.parent!, 'DuoActionSign');
    badge.setPosition(mid.x, mid.y + (a.getComponent(UITransform)?.height ?? 60 * unit), 0);
    const g = badge.addComponent(Graphics);
    g.fillColor = GLAZE;
    g.strokeColor = GOLD;
    g.lineWidth = 1.5 * unit;
    g.circle(0, 0, 22 * unit);
    g.fill();
    g.stroke();
    const icon = uiNode(badge, 'Icon').addComponent(Graphics);
    icon.strokeColor = INK;
    paintRingIcon(icon, action, 13 * unit);
    tween(badge).delay(2).call(() => badge.destroy()).start();
}
