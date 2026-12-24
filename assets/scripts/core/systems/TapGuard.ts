// Engine hook for the global tap guard. Node.dispatchEvent is the single path every engine touch
// takes, so it covers both Button CLICK and raw TOUCH_END listeners.
// Off switch for QA scripts: ?tapGuard=off, localStorage tapGuard=off, or globalThis.__tapGuardOff = true.
import { Director, director, Event, Node, UIOpacity } from 'cc';
import { tapGuard, TapNode } from './TapGuardCore';

const BUSY_OPACITY = 140;
let installed = false;

function switchedOff(): boolean {
    try {
        if (Reflect.get(globalThis, '__tapGuardOff') === true) return true;
        if (typeof location !== 'undefined' && /[?&]tapGuard=off\b/.test(location.search)) return true;
        return typeof localStorage !== 'undefined' && localStorage.getItem('tapGuard') === 'off';
    } catch {
        return false;
    }
}

/** Dims the pressed node while its action is in flight. */
function dimNode(target: TapNode): () => void {
    if (!(target instanceof Node) || !target.isValid) return () => undefined;
    const opacity = target.getComponent(UIOpacity) ?? target.addComponent(UIOpacity);
    const before = opacity.opacity;
    opacity.opacity = BUSY_OPACITY;
    return () => {
        // Leave it alone if the screen restyled the node meanwhile.
        if (opacity.isValid && opacity.opacity === BUSY_OPACITY) opacity.opacity = before;
    };
}

/** Idempotent. Never throws: a failed install simply leaves the game unguarded. */
export function installTapGuard(): void {
    if (installed) return;
    installed = true;
    try {
        const proto = Node.prototype;
        const original = proto.dispatchEvent;
        if (typeof original !== 'function') return;
        tapGuard.decorateBusy = dimNode;
        proto.dispatchEvent = function (this: Node, event: Event): void {
            if (switchedOff()) {
                tapGuard.enabled = false;
                original.call(this, event);
                return;
            }
            tapGuard.enabled = true;
            tapGuard.intercept(this, event, () => original.call(this, event));
        };
        director.on(Director.EVENT_AFTER_SCENE_LAUNCH, () => tapGuard.releaseScene());
    } catch (error) {
        console.warn('[TapGuard] install failed', error);
    }
}
