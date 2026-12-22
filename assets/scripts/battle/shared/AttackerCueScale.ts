/**
 * 攻擊者閃光的縮放計算（純函式、不依賴引擎；UnitRenderer.playAttackerCue 與測試共用）。
 * 閃光：0.07 秒放大到 1.12 倍，再 0.12 秒回到基準，共 0.19 秒。
 */
export const ATTACKER_CUE_UP_SEC = 0.07;
export const ATTACKER_CUE_DOWN_SEC = 0.12;
export const ATTACKER_CUE_TOTAL_SEC = ATTACKER_CUE_UP_SEC + ATTACKER_CUE_DOWN_SEC;
export const ATTACKER_CUE_PEAK_RATIO = 1.12;

export interface CueScale { x: number; y: number; z: number; }

/** 閃光放大目標：x、y 乘 1.12，z 不動。 */
export function attackerCuePeak(base: CueScale): CueScale {
  return { x: base.x * ATTACKER_CUE_PEAK_RATIO, y: base.y * ATTACKER_CUE_PEAK_RATIO, z: base.z };
}

/** 一次閃光的開始指令：基準、放大目標、是否要先停掉同節點上進行中的閃光，以及這次閃光的編號（結束時用來核對）。 */
export interface CueStart { base: CueScale; peak: CueScale; stopPrevious: boolean; token: number; }

/**
 * 同一攻擊者節點的閃光狀態（只記在記憶體中）。
 * 閃光進行中再次出手：沿用第一次記下的原始 scale 當基準，並要求呼叫端先停掉舊閃光；
 * 不以閃光中途的值當基準，連續受擊時 scale 不會逐次放大。
 */
export class AttackerCueScaler {
    private readonly inFlight = new WeakMap<object, { base: CueScale; token: number }>();
    private nextToken = 1;

    begin(node: object, current: CueScale): CueStart {
        const flight = this.inFlight.get(node);
        const base = flight ? { ...flight.base } : { ...current };
        const token = this.nextToken++;
        this.inFlight.set(node, { base, token });
        return { base, peak: attackerCuePeak(base), stopPrevious: flight !== undefined, token };
    }

    /** 閃光跑完時呼叫；只有仍是同一次閃光才清除（舊閃光被打斷後的計時不會誤清新閃光）。 */
    end(node: object, token: number): void {
        if (this.inFlight.get(node)?.token === token) this.inFlight.delete(node);
    }
}
