/**
 * LifeRingAct — 當場演出（獨立元件）。
 * 玩家對武將：淡色雙人剪影（看不出是誰）疊在對方大頭上方；武將對武將：兩顆大頭互相靠近輕晃，上方動作示意圖。
 */
import { Color, Graphics, Node, Tween, tween, UITransform, Vec3 } from 'cc';
import { uiLabel, uiNode, uiWrite } from '../../kit/UiKitNodes';
import { ringShadePose, type RingActionId, type RingShadePose } from '../LifeRingMenuModel';
import { paintRingIcon } from './LifeRingIcons';

/** 淡色無臉；左右兩色加深色輪廓，重疊時仍分得出兩個人 */
const SHADE_L = new Color(160, 196, 210, 235);
const SHADE_R = new Color(222, 190, 170, 235);
const LINE = new Color(52, 78, 94, 220);
const GLAZE = new Color(248, 250, 248, 230);
const GOLD = new Color(190, 154, 90, 255);
const INK = new Color(23, 68, 90, 255);
const HEART = new Color(224, 82, 110, 255);
/** 整段約 2.6 秒，點一下直接收尾 */
const MEET_SEC = 0.5;
const HOLD_SEC = 2.1;

/** 身高＝半身寬 × 2.6 */
const TALL = 2.6;

/** 身體：兩腳、長袍、頭和髮髻 */
function shadeBody(parent: Node, side: -1 | 1, s: number, unit: number): Node {
    const n = uiNode(parent, side < 0 ? 'ShadeL' : 'ShadeR');
    const g = n.addComponent(Graphics);
    const h = s * TALL;
    g.fillColor = side < 0 ? SHADE_L : SHADE_R;
    g.strokeColor = LINE;
    g.lineWidth = 1.5 * unit;
    const shape = (points: ReadonlyArray<readonly [number, number]>): void => {
        points.forEach(([x, y], i) => (i === 0 ? g.moveTo(x * s, y * h) : g.lineTo(x * s, y * h)));
        g.close();
        g.fill();
        g.stroke();
    };
    shape([[-0.38, 0], [-0.1, 0], [-0.06, 0.22], [-0.3, 0.22]]);
    shape([[0.1, 0], [0.38, 0], [0.3, 0.22], [0.06, 0.22]]);
    shape([[-0.38, 0.64], [0.38, 0.64], [0.56, 0.16], [-0.56, 0.16]]);
    g.circle(side * s * 0.12, h * 0.98, s * 0.17);
    g.fill();
    g.stroke();
    g.circle(0, h * 0.8, s * 0.38);
    g.fill();
    g.stroke();
    return n;
}

/** 手臂畫在兩個身體之上（擁抱時看得到繞到背後的手）；finalX＝站定位置 */
function shadeArms(parent: Node, side: -1 | 1, s: number, unit: number, pose: RingShadePose, finalX: number): Node {
    const n = uiNode(parent, side < 0 ? 'ArmsL' : 'ArmsR');
    const g = n.addComponent(Graphics);
    const h = s * TALL;
    g.lineCap = Graphics.LineCap.ROUND;
    g.lineJoin = Graphics.LineJoin.ROUND;
    pose.hands.forEach((hand, i) => {
        const sx = (i === 0 ? -side : side) * s * 0.32;
        const hx = hand.x * s - finalX;
        const hy = hand.y * h;
        const trace = (): void => {
            g.moveTo(sx, h * 0.58);
            g.lineTo((sx + hx) / 2, (h * 0.58 + hy) / 2 - h * 0.08);
            g.lineTo(hx, hy);
            g.stroke();
        };
        g.strokeColor = LINE;
        g.lineWidth = s * 0.24 + 3 * unit;
        trace();
        g.strokeColor = side < 0 ? SHADE_L : SHADE_R;
        g.lineWidth = s * 0.24;
        trace();
        g.fillColor = side < 0 ? SHADE_L : SHADE_R;
        g.strokeColor = LINE;
        g.lineWidth = 1.5 * unit;
        g.circle(hx, hy, s * 0.17);
        g.fill();
        g.stroke();
    });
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

/** 正在播的那一段：一次只播一段 */
let playing: (() => void) | null = null;

/** 玩家對武將 */
export function playRingAct(o: RingActOptions): RingActHandle {
    playing?.(); // 上一段還在就直接收掉（不補它的收尾），免得兩段疊在一起、第一段收不掉
    const root = uiNode(o.parent, 'LifeRingAct');
    root.setPosition(o.x, o.y, 0);
    const s = 24 * o.unit;
    const sides = [-1, 1] as const;
    const poses = sides.map((side) => ringShadePose(o.action, side));
    const finals = sides.map((side, i) => side * poses[i].half * s);
    const bodies = sides.map((side) => shadeBody(root, side, s, o.unit));
    const arms = sides.map((side, i) => shadeArms(root, side, s, o.unit, poses[i], finals[i]));
    sides.forEach((side, i) => {
        for (const n of [bodies[i], arms[i]]) {
            n.setPosition(side * s * 3.2, 0, 0);
            const at = new Vec3(finals[i], 0, 0);
            const t = tween(n).to(MEET_SEC, { position: at }, { easing: 'sineOut' });
            if (poses[i].bow) t.to(0.35, { angle: -poses[i].bow }).to(0.35, { angle: 0 });
            else t.to(0.18, { position: new Vec3(at.x, 5 * o.unit, 0) }).to(0.18, { position: at }).to(0.18, { position: new Vec3(at.x, 3 * o.unit, 0) }).to(0.18, { position: at });
            t.start();
        }
    });
    if (o.delta) {
        const heart = uiNode(root, 'Heart');
        heart.setPosition(s * 3, s * 2.2, 0);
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
        if (playing === close) playing = null;
        Tween.stopAllByTarget(timer);
        if (root.isValid) root.destroy();
    };
    const finish = (): void => {
        if (done) return;
        close();
        o.onDone();
    };
    tween(timer).delay(MEET_SEC + HOLD_SEC).call(finish).start();
    playing = close;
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
