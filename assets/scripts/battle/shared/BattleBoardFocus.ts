// @spec-source → 手機戰場版面規格-1222「直拿鏡頭與拖曳」
/**
 * BattleBoardFocus — 戰場演出與手機直拿鏡頭之間的薄橋接。
 * 演出端只說「這一格有動作」；鏡頭端（PhonePortraitBoard）沒掛上時什麼都不做，橫拿與電腦不受影響。
 */
type FocusSink = (lane: number, depth: number) => void;

let sink: FocusSink | null = null;
let panning = false;

export function setBoardFocusSink(next: FocusSink | null): void { sink = next; }
export function focusBoardCell(lane: number, depth: number): void { sink?.(lane, depth); }

/** 玩家正在拖戰場；這次放手不能當成點格子 */
export function setBoardPanning(next: boolean): void { panning = next; }
export function isBoardPanning(): boolean { return panning; }
