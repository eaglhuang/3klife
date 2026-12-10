/**
 * 延後一幀釋放材質（PROG-2-11311）。
 *
 * Node.destroy() 在幀末才真正生效，渲染器在那之前仍可能引用節點上的材質；
 * 因此材質不能在 destroy 呼叫當下立即銷毀，必須跨過至少一個完整幀後再釋放。
 * 本模組不依賴 cc，事件來源以介面注入，方便單元測試。
 */

export interface FrameEventSource {
    on(type: string, callback: () => void): unknown;
    off(type: string, callback: () => void): unknown;
}

export interface ReleasableMaterial {
    readonly isValid?: boolean;
    destroy(): unknown;
}

/**
 * 在 afterDrawEvent 上計數，等待 framesToWait 個幀事件後，於下一個幀事件銷毀所有材質。
 * 預設 framesToWait = 1 即：本幀結束不釋放，下一幀結束才釋放。
 */
export function scheduleDeferredMaterialRelease<T extends ReleasableMaterial>(
    materials: readonly T[],
    frames: FrameEventSource,
    afterDrawEvent: string,
    framesToWait: number = 1,
): void {
    if (materials.length === 0) {
        return;
    }
    const pending = materials.slice();
    let framesLeft = Math.max(0, framesToWait);
    const tick = (): void => {
        if (framesLeft > 0) {
            framesLeft -= 1;
            return;
        }
        frames.off(afterDrawEvent, tick);
        pending.forEach((material) => {
            if (material.isValid !== false) {
                material.destroy();
            }
        });
    };
    frames.on(afterDrawEvent, tick);
}
