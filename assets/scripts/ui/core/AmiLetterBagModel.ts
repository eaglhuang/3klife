/**
 * AmiLetterBagModel — 阿米名帖演出的狀態與順序（純邏輯，不依賴 cc）。
 * 抽到誰、順序、機率與保底在進來之前就決定好了；這裡只記哪幾封打開過，不改結果。
 */
export interface AmiLetter {
    readonly id: string;
    readonly name: string;
    readonly rarity: string;
}

/** 'later'＝先放著；其餘（看完、略過、畫面被收掉）都接著看原本的結果頁 */
export type AmiBagEnd = 'results' | 'later';

export class AmiLetterBagModel {
    private readonly _opened = new Set<number>();
    constructor(readonly letters: readonly AmiLetter[]) {}

    public isOpen(index: number): boolean { return this._opened.has(index); }
    public get openCount(): number { return this._opened.size; }
    public get done(): boolean { return this._opened.size === this.letters.length; }

    /** 打開一封；已經開過或不存在回 false */
    public open(index: number): boolean {
        if (index < 0 || index >= this.letters.length || this._opened.has(index)) return false;
        this._opened.add(index);
        return true;
    }
}

/**
 * 在原本的結果頁前面插一段演出。
 * 先放行入帳（settle）再演：演到一半關掉遊戲，重複卡也已經記上。演出出錯照樣看結果。
 */
export async function runAmiBag(steps: {
    settle: () => void;
    show: () => Promise<AmiBagEnd>;
    present: () => Promise<void>;
    later: () => void;
    failed?: (error: unknown) => void;
}): Promise<void> {
    steps.settle();
    let end: AmiBagEnd = 'results';
    try {
        end = await steps.show();
    } catch (error) {
        steps.failed?.(error);
    }
    if (end === 'later') { steps.later(); return; }
    await steps.present();
}
