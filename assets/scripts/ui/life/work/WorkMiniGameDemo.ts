/**
 * WorkMiniGameDemo — 打工小遊戲「第一次玩」示範畫面（鐵匠、釣魚、採藥共用）。
 *
 * 入口：startWorkMiniDemo(parent, kind, vw, vh, onEnd, startMs?)
 *   parent 是遊戲的 root（已撐滿 Canvas）；示範覆蓋整個畫面，點任意處跳過。
 *   onEnd() 只呼叫一次：播完或跳過時（示範節點已銷毀）。
 * 時序在 core/life/work/WorkMiniGameTutorial.ts；這裡只負責畫與文字。
 * 圖示用 Graphics 畫（標記、浮標、藥草／毒草、手指、判定勾叉），不畫死字；文字一律走翻譯鍵。
 * 顏色取 UxStyle 色票，不用橘色；圖示加深色描邊。示範期間遊戲時間不前進（由呼叫端的 update 停住）。
 */
import { Color, Graphics, Label, LabelOutline, Node, UITransform } from 'cc';
import { services } from '../../../core/managers/ServiceLoader';
import { workMiniZhTw } from '../../../core/life/work/WorkMiniGameText';
import { workMiniFitFont } from '../../../core/life/work/WorkMiniGameLayout';
import {
    skipWorkTutorial, stepWorkTutorial, workTutorialFrame, WORK_TUTORIAL_TOTAL_MS,
    type WorkTutorialKind, type WorkTutorialState,
} from '../../../core/life/work/WorkMiniGameTutorial';
import { UX_BOX, UX_TEXT } from '../../coreux/UxStyle';

export interface WorkMiniDemoHandle {
    update(dt: number): void;
    /** 目前示範已過的毫秒（切語言重建時沿用） */
    elapsedMs(): number;
    /** 銷毀示範節點（不呼叫 onEnd） */
    destroy(): void;
}

function hex(h: string, alpha = 255): Color {
    const n = parseInt(h.replace('#', '').slice(0, 6), 16);
    return new Color((n >> 16) & 255, (n >> 8) & 255, n & 255, alpha);
}

const C_VEIL = hex(UX_BOX.cover.fill, 235);
const C_PANEL = hex(UX_BOX.row.fill);
const C_PANEL_EDGE = hex(UX_BOX.row.edge!);
const C_INK = hex(UX_TEXT.ink);
const C_CREAM = hex(UX_TEXT.cream);
const C_HI = hex(UX_TEXT.hi);
const C_RED = hex(UX_TEXT.red);
const C_DIM = hex(UX_TEXT.dim);
const C_TRACK = hex(UX_BOX.bar.fill);
const C_TRACK_EDGE = hex(UX_BOX.bar.edge!);
const C_WATER = hex(UX_BOX.rowR.edge!, 150);
const C_BAND = hex(UX_BOX.rowR.edge!, 110);
/** 沫散後的灰色（集中常數，與 TeaMiniGameView 相同） */
const C_FOAM_GREY = new Color(138, 138, 138, 255);

/** 文字：有譯文用譯文，沒有用繁中保底（不露出鍵名） */
export function workMiniTxt(key: string, ...args: Array<string | number>): string {
    const zh = workMiniZhTw(key);
    const a = args.map(String);
    const fill = (s: string) => {
        let out = s;
        a.forEach((v, i) => { out = out.split(`{${i}}`).join(v); });
        return out;
    };
    try {
        const i18n = services().i18n;
        return i18n ? i18n.tr(key, zh, ...a) : fill(zh);
    } catch {
        return fill(zh);
    }
}

/** 示範內的文字框：固定大小，字級依 1.5 倍字寬預留後縮字（workMiniFitFont） */
function makeText(parent: Node, name: string, x: number, y: number, w: number, h: number, size: number, text: string, color: Color): Label {
    const n = new Node(name);
    n.layer = parent.layer;
    n.addComponent(UITransform).setContentSize(w, h);
    const lbl = n.addComponent(Label);
    lbl.string = text;
    lbl.fontSize = workMiniFitFont(text, w, size);
    lbl.lineHeight = Math.round(lbl.fontSize * 1.3);
    lbl.color = color;
    lbl.horizontalAlign = Label.HorizontalAlign.CENTER;
    lbl.verticalAlign = Label.VerticalAlign.CENTER;
    lbl.overflow = Label.Overflow.SHRINK;
    const o = n.addComponent(LabelOutline);
    o.color = C_INK;
    o.width = 3;
    n.setPosition(x, y, 0);
    parent.addChild(n);
    return lbl;
}

/** 開始示範；startMs 讓切語言重建時接著原本的時刻播 */
export function startWorkMiniDemo(
    parent: Node,
    kind: WorkTutorialKind,
    vw: number,
    vh: number,
    onEnd: () => void,
    startMs = 0,
): WorkMiniDemoHandle {
    let state: WorkTutorialState = { elapsedMs: Math.min(startMs, WORK_TUTORIAL_TOTAL_MS), ended: false };
    let alive = true;

    const root = new Node('TutorialDemo');
    root.layer = parent.layer;
    root.addComponent(UITransform).setContentSize(vw, vh);
    parent.addChild(root);

    const bg = new Node('Veil');
    bg.layer = root.layer;
    bg.addComponent(UITransform).setContentSize(vw, vh);
    const bgG = bg.addComponent(Graphics);
    bgG.fillColor = C_VEIL;
    bgG.rect(-vw / 2, -vh / 2, vw, vh);
    bgG.fill();
    root.addChild(bg);

    // 圖示區（中間偏上）
    const fw = Math.min(vw * 0.8, 520);
    const fh = Math.min(vh * 0.28, 300);
    const fy = vh * 0.08;
    const figNode = new Node('Fig');
    figNode.layer = root.layer;
    figNode.addComponent(UITransform).setContentSize(vw, vh);
    const g = figNode.addComponent(Graphics);
    figNode.setPosition(0, fy, 0);
    root.addChild(figNode);

    const lblBadge = makeText(root, 'Badge', -vw / 2 + 110, vh / 2 - 60, 180, 56, 34, workMiniTxt('work.mini.tutorial.demo'), C_CREAM);
    const lblJudge = makeText(root, 'Judge', 0, fy - fh / 2 - 70, Math.min(vw * 0.9, 560), 80, 40, '', C_CREAM);
    const lblSkip = makeText(root, 'Skip', 0, -vh / 2 + 60, Math.min(vw * 0.8, 400), 50, 28, workMiniTxt('work.mini.tutorial.skip'), C_DIM);

    const finish = (): void => {
        if (!alive) return;
        alive = false;
        root.destroy();
        onEnd();
    };
    root.on(Node.EventType.TOUCH_START, () => {
        if (!alive) return;
        state = skipWorkTutorial(state);
        finish();
    }, root);

    const drawFig = (): void => {
        const f = workTutorialFrame(state);
        g.clear();
        const side = f.side ?? 'success';
        const t = Math.min(f.t, 1);
        // 圖示底框
        g.fillColor = C_PANEL;
        g.strokeColor = C_PANEL_EDGE;
        g.lineWidth = 4;
        g.roundRect(-fw / 2, -fh / 2, fw, fh, 20);
        g.fill();
        g.stroke();
        const tapped = f.tapped;
        let fingerX = 0;
        let fingerY = kind === 'smithy' ? -fh * 0.3 : kind === 'fishing' ? -fh * 0.38 : -fh * 0.05;

        if (kind === 'smithy') {
            const barW = fw * 0.8;
            g.fillColor = C_TRACK;
            g.strokeColor = C_TRACK_EDGE;
            g.lineWidth = 3;
            g.rect(-barW / 2, -14, barW, 28);
            g.fill();
            g.stroke();
            // 綠區在正中
            g.fillColor = C_HI;
            g.rect(-barW * 0.1, -14, barW * 0.2, 28);
            g.fill();
            // 標記：成功段移到中間，失敗段停在綠區外
            const tt = Math.min(t, 0.5) / 0.5;
            const pos = side === 'success' ? 0.05 + 0.45 * tt : 0.05 + 0.05 * tt;
            const mx = (pos - 0.5) * barW;
            g.fillColor = C_CREAM;
            g.strokeColor = C_INK;
            g.lineWidth = 3;
            g.rect(mx - 6, -fh * 0.22, 12, fh * 0.44);
            g.fill();
            g.stroke();
        } else if (kind === 'fishing') {
            g.fillColor = C_WATER;
            g.rect(-fw / 2, -fh / 2, fw, fh / 2);
            g.fill();
            // 咬鉤視窗：成功段 0.2～0.8，失敗段 0.2～0.4（點下時已過）
            const winEnd = side === 'success' ? 0.8 : 0.4;
            const lit = t >= 0.2 && t <= winEnd;
            const bob = lit ? Math.sin(f.t * 60) * 10 : 0;
            g.strokeColor = C_INK;
            g.lineWidth = 4;
            g.moveTo(0, fh / 2);
            g.lineTo(0, fh * 0.1 + bob + 14);
            g.stroke();
            g.fillColor = lit ? C_RED : C_CREAM;
            g.circle(0, fh * 0.1 + bob, 16);
            g.fill();
            g.stroke();
            if (lit) {
                const remain = Math.max(0, 1 - (t - 0.2) / (winEnd - 0.2));
                g.fillColor = C_TRACK;
                g.rect(-fw * 0.4, -fh / 2 + 10, fw * 0.8, 16);
                g.fill();
                g.fillColor = C_HI;
                g.rect(-fw * 0.4, -fh / 2 + 10, fw * 0.8 * remain, 16);
                g.fill();
            }
        } else if (kind === 'tea') {
            // 茶藝：碗中一圈軌道，手指沿圈畫；成功段慢畫、沫厚轉金；失敗段快畫、沫散成灰
            const R = Math.min(fw, fh) * 0.3;
            const bowlR = R * 0.95;
            g.fillColor = C_TRACK;
            g.strokeColor = C_TRACK_EDGE;
            g.lineWidth = 3;
            g.circle(0, 0, bowlR);
            g.fill();
            g.stroke();
            g.strokeColor = C_BAND;
            g.lineWidth = R * 0.6;
            g.circle(0, 0, R);
            g.stroke();
            const foamR = side === 'success' ? bowlR * (0.35 + 0.6 * t) : bowlR * 0.5;
            g.fillColor = side === 'success' ? C_HI : C_FOAM_GREY;
            g.strokeColor = C_INK;
            g.lineWidth = 3;
            g.circle(0, 0, foamR);
            g.fill();
            g.stroke();
            // 手指位置：成功段一圈約 5 秒，失敗段約 1.7 秒一圈
            const ang = -Math.PI / 2 + Math.PI * 2 * t * (side === 'success' ? 1 : 3);
            fingerX = Math.cos(ang) * R;
            fingerY = Math.sin(ang) * R;
        } else {
            // 採藥：一格，成功是藥草（三片葉），失敗是毒草（紅球黑點）
            const s = fh * 0.55;
            const appear = t >= 0.1;
            g.fillColor = hex(UX_BOX.rowOn.edge!, 90);
            g.strokeColor = C_INK;
            g.lineWidth = 3;
            g.rect(-s / 2, fingerY - s / 2, s, s);
            g.fill();
            g.stroke();
            if (appear) {
                const cy = fingerY;
                if (side === 'success') {
                    g.fillColor = C_CREAM;
                    for (const [dx, dy] of [[-s * 0.15, s * 0.05], [s * 0.15, s * 0.05], [0, s * 0.15]] as Array<[number, number]>) {
                        g.circle(dx, cy + dy, s * 0.16);
                        g.fill();
                        g.stroke();
                    }
                } else {
                    g.fillColor = C_RED;
                    g.circle(0, cy, s * 0.3);
                    g.fill();
                    g.stroke();
                    g.fillColor = C_INK;
                    for (const [dx, dy] of [[-s * 0.1, s * 0.08], [s * 0.1, s * 0.05], [0, -s * 0.1]] as Array<[number, number]>) {
                        g.circle(dx, cy + dy, s * 0.05);
                        g.fill();
                    }
                }
            }
        }

        // 手指：點下前在按點處；點下後畫漣漪
        g.fillColor = C_CREAM;
        g.strokeColor = C_INK;
        g.lineWidth = 3;
        if (!tapped) {
            g.circle(fingerX, fingerY, 16);
            g.fill();
            g.stroke();
        } else {
            const age = f.tapAgeMs;
            g.strokeColor = C_HI;
            g.lineWidth = 6;
            g.circle(fingerX, fingerY, 20 + Math.min(age, 500) / 500 * 40);
            g.stroke();
            g.fillColor = C_CREAM;
            g.strokeColor = C_INK;
            g.lineWidth = 3;
            g.circle(fingerX, fingerY, 16);
            g.fill();
            g.stroke();
        }

        // 判定圖示（點下後）：成功＝勾（金色），失敗＝叉（紅色）；畫在圖示上方，不畫字
        if (tapped) {
            const ix = 0;
            const iy = fh * 0.3;
            const r = 36;
            g.lineWidth = 12;
            g.strokeColor = C_INK;
            if (side === 'success') {
                g.moveTo(ix - r, iy);
                g.lineTo(ix - r * 0.2, iy - r * 0.8);
                g.lineTo(ix + r, iy + r * 0.8);
                g.stroke();
                g.lineWidth = 6;
                g.strokeColor = C_HI;
                g.moveTo(ix - r, iy);
                g.lineTo(ix - r * 0.2, iy - r * 0.8);
                g.lineTo(ix + r, iy + r * 0.8);
                g.stroke();
            } else {
                g.moveTo(ix - r, iy - r);
                g.lineTo(ix + r, iy + r);
                g.moveTo(ix + r, iy - r);
                g.lineTo(ix - r, iy + r);
                g.stroke();
                g.lineWidth = 6;
                g.strokeColor = C_RED;
                g.moveTo(ix - r, iy - r);
                g.lineTo(ix + r, iy + r);
                g.moveTo(ix + r, iy - r);
                g.lineTo(ix - r, iy + r);
                g.stroke();
            }
        }
        lblJudge.string = tapped ? workMiniTxt(`work.mini.${kind}.tutorial.${side === 'success' ? 'ok' : 'ng'}`) : '';
    };

    drawFig();
    return {
        update(dt: number): void {
            if (!alive) return;
            state = stepWorkTutorial(state, dt * 1000);
            if (state.ended) { finish(); return; }
            drawFig();
        },
        elapsedMs(): number {
            return state.elapsedMs;
        },
        destroy(): void {
            if (!alive) return;
            alive = false;
            if (root.isValid) root.destroy();
        },
    };
}

