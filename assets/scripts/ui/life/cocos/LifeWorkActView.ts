/**
 * LifeWorkActView — 播一段打工短動作：依序通知要播哪個 Q 動作片段，並在頭旁邊畫特效。
 * 掛在小人節點底下，播完自己移除；小人先被移除也沒關係。
 */
import { _decorator, Color, Component, Graphics, Node } from 'cc';
import type { LifeWorkActStep } from '../../../core/life/work/LifeWork';
import { workFxShapes } from '../LifeWorkFx';
import { newUiNode } from './LifeUiKit';

const { ccclass } = _decorator;

/** 特效至少播這麼久才看得清楚；會疊到下一步 */
const FX_MIN_SEC = 0.9;

export interface LifeWorkActHost {
    /** 每一步開始時呼叫，由場景播對應的動作片段 */
    readonly onClip: (clip: string, sec: number) => void;
    readonly onDone?: () => void;
}

@ccclass('LifeWorkActView')
export class LifeWorkActView extends Component {
    private steps: readonly LifeWorkActStep[] = [];
    private starts: number[] = [];
    private endAt = 0;
    private at = 0;
    private next = 0;
    private headPx = 1;
    private host: LifeWorkActHost | null = null;
    private pen: Graphics | null = null;

    /** headPx＝頭在父節點座標裡的高度；原點要在頭的中心 */
    public static play(head: Node, steps: readonly LifeWorkActStep[], headPx: number, host: LifeWorkActHost): LifeWorkActView {
        const node = newUiNode('LifeWorkAct', head);
        const view = node.addComponent(LifeWorkActView);
        view.pen = node.addComponent(Graphics);
        view.steps = steps;
        view.headPx = headPx;
        view.host = host;
        let sum = 0;
        for (const s of steps) {
            view.starts.push(sum);
            view.endAt = Math.max(view.endAt, sum + (s.fx ? Math.max(FX_MIN_SEC, s.sec) : s.sec));
            sum += s.sec;
        }
        return view;
    }

    protected update(dt: number): void {
        const host = this.host;
        if (!host) return;
        this.at += dt;
        while (this.next < this.steps.length && this.at >= this.starts[this.next]) {
            const s = this.steps[this.next++];
            host.onClip(s.clip, s.sec);
        }
        if (this.at >= this.endAt) {
            this.host = null;
            this.node.destroy();
            host.onDone?.();
            return;
        }
        this.draw();
    }

    private draw(): void {
        const g = this.pen;
        if (!g) return;
        g.clear();
        const k = this.headPx;
        this.steps.forEach((s, i) => {
            if (!s.fx || i >= this.next) return;
            for (const shape of workFxShapes(s.fx, (this.at - this.starts[i]) / Math.max(FX_MIN_SEC, s.sec))) {
                g.fillColor = new Color(shape.color[0], shape.color[1], shape.color[2], shape.color[3]);
                if (shape.kind === 'dot') {
                    g.circle(shape.x * k, shape.y * k, Math.max(0, shape.r * k));
                } else {
                    shape.pts.forEach(([x, y], n) => (n ? g.lineTo(x * k, y * k) : g.moveTo(x * k, y * k)));
                    g.close();
                }
                g.fill();
            }
        });
    }
}
