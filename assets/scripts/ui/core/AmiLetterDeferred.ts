/**
 * AmiLetterDeferred — 阿米名帖被彈窗名額擠掉時，記到玩家下次回大廳再補（純邏輯）。
 * 「回大廳」＝被擠掉之後開過別的整頁、又關掉。
 */
export class AmiLetterDeferred {
    private _state: 'none' | 'waiting' | 'left' = 'none';

    /** 名額滿了、這次沒開 */
    defer(): void {
        if (this._state === 'none') this._state = 'waiting';
    }

    /** 大廳被別的整頁蓋住 */
    leftHall(): void {
        if (this._state === 'waiting') this._state = 'left';
    }

    /** 回到大廳：該補就回 true（只回一次） */
    takeOnReturn(): boolean {
        if (this._state !== 'left') return false;
        this._state = 'none';
        return true;
    }
}
