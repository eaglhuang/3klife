// @spec-source → 生活技能專屬玩法：拖曳輸入（藥草秤重／榫卯／玉雕／造紙／撐船共用）
/**
 * SkillPlayDrag — 拖曳輸入的純邏輯：把控制區內的像素座標換成 0..1，並只追蹤第一根手指。
 * 畫面端（LifeSkillPlayView）把觸控／滑鼠事件餵進來，玩法只收到 DragEvent2D。
 */
export type DragPhase = 'start' | 'move' | 'end' | 'cancel';

export interface DragInput {
    readonly phase: DragPhase;
    /** 目前位置（控制區左下角為 0,0、右上角 1,1；拖出界會夾回邊緣） */
    readonly x: number;
    readonly y: number;
    /** 按下的起點 */
    readonly startX: number;
    readonly startY: number;
    /** 與上一個事件的位移（未夾邊，甩出界也算得到力道） */
    readonly dx: number;
    readonly dy: number;
}

const unit = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

export class DragTracker {
    private pointer: number | null = null;
    private sx = 0;
    private sy = 0;
    private lx = 0;
    private ly = 0;

    constructor(private readonly w: number, private readonly h: number) {}

    /** localX／localY：控制區本地像素。已有手指在拖時，其他手指一律忽略（回傳 null） */
    feed(phase: DragPhase, pointerId: number, localX: number, localY: number): DragInput | null {
        const nx = this.w > 0 ? localX / this.w : 0;
        const ny = this.h > 0 ? localY / this.h : 0;
        if (phase === 'start') {
            if (this.pointer !== null) return null;
            this.pointer = pointerId;
            this.sx = this.lx = nx;
            this.sy = this.ly = ny;
        } else if (this.pointer !== pointerId) {
            return null;
        }
        const out: DragInput = { phase, x: unit(nx), y: unit(ny), startX: unit(this.sx), startY: unit(this.sy), dx: nx - this.lx, dy: ny - this.ly };
        this.lx = nx;
        this.ly = ny;
        if (phase === 'end' || phase === 'cancel') this.pointer = null;
        return out;
    }
}
