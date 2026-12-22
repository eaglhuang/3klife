/**
 * UIMirrorAmbientMotion — 把命鏡低頻動效套到節點透明度（BMV3-04；PROG-2-2068）
 *
 * 以節點目前的透明度為基準乘上倍率，所以不會蓋掉內容契約設的英靈亮度（spiritBrightness）：
 * 若偵測到透明度被外部改過（不等於上次寫入值），就把新值當成新基準。
 */
import { Node, UIOpacity } from 'cc';
import { MIRROR_AMBIENT_EFFECTS, mirrorAmbientFactor, type MirrorAmbientEffectSpec } from '../../core/systems/MirrorAmbientMotion';

/** 每 0.1 秒更新一次即可，低頻動效不需要逐幀 */
export const MIRROR_AMBIENT_TICK_SEC = 0.1;

interface AmbientTarget {
    spec: MirrorAmbientEffectSpec;
    node: Node;
    base: number;
    written: number | null;
}

function findByName(root: Node, name: string): Node | null {
    for (const child of root.children) {
        if (child.name === name) return child;
        const found = findByName(child, name);
        if (found) return found;
    }
    return null;
}

export class MirrorAmbientDriver {
    private _elapsed = 0;
    private readonly _targets: AmbientTarget[] = [];
    private readonly _expected: number;

    constructor(private readonly _root: Node, private readonly _specs: readonly MirrorAmbientEffectSpec[] = MIRROR_AMBIENT_EFFECTS) {
        this._collect();
        this._expected = this._targets.length;
    }

    private _collect(): void {
        this._targets.length = 0;
        for (const spec of this._specs) {
            const node = findByName(this._root, spec.nodeName);
            if (node && node.isValid !== false) this._targets.push({ spec, node, base: 255, written: null });
        }
    }

    get targetCount(): number {
        return this._targets.length;
    }

    tick(dt: number): void {
        if (this._root.isValid === false) return;
        this._elapsed += dt;
        // 直橫切換會銷毀並重建畫面節點：重新找一次。排程裡丟例外會讓整個遊戲停在這一格
        if (this._targets.length < this._expected || this._targets.some((target) => target.node.isValid === false)) this._collect();
        for (const target of this._targets) {
            const opacity = target.node.getComponent(UIOpacity) ?? target.node.addComponent(UIOpacity);
            if (target.written === null || opacity.opacity !== target.written) target.base = opacity.opacity;
            const value = Math.round(target.base * mirrorAmbientFactor(target.spec, this._elapsed));
            opacity.opacity = value;
            target.written = value;
        }
    }
}

/** 命鏡 screen host（Cocos Component 的 node 與 schedule） */
export interface MirrorAmbientHost {
    node: Node;
    schedule(callback: () => void, interval?: number): void;
}

const drivers = new WeakMap<Node, MirrorAmbientDriver>();

/** 掛在命鏡 screen host 上；停放後取回的 host 排程還在，沿用原本的 driver，不重複排程 */
export function startMirrorAmbientMotion(host: MirrorAmbientHost): MirrorAmbientDriver {
    const running = drivers.get(host.node);
    if (running) return running;
    const driver = new MirrorAmbientDriver(host.node);
    if (driver.targetCount > 0) drivers.set(host.node, driver);
    if (driver.targetCount > 0) host.schedule(() => driver.tick(MIRROR_AMBIENT_TICK_SEC), MIRROR_AMBIENT_TICK_SEC);
    return driver;
}
