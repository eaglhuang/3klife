/**
 * AmiLetterBagModel — 阿米名帖演出的狀態與順序（純邏輯，不依賴 cc）。
 * 抽到誰、順序、機率與保底在進來之前就決定好了；這裡只記哪幾封打開過，不改結果。
 */
export interface AmiLetter {
    readonly id: string;
    readonly name: string;
    readonly rarity: string;
}

/** 'all'＝全部打開（接著翻牌演出）；'results'＝看完或略過；'gone'＝畫面被收掉，下次再演 */
export type AmiBagEnd = 'results' | 'all' | 'gone';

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
 * 信袋 → 十張總覽 → 收下。只有玩家在總覽按了確認才記「看完」；
 * 中途關遊戲或畫面被收掉都不記，下次進大廳用同一份名單再演。信袋畫面出錯就直接看總覽。
 */
export async function runAmiTenLetters(steps: {
    bag: () => Promise<AmiBagEnd>;
    /** replay＝要不要演翻牌；回傳玩家是否按了確認 */
    overview: (replay: boolean) => Promise<boolean>;
    finish: () => Promise<void>;
    failed?: (error: unknown) => void;
}): Promise<void> {
    let end: AmiBagEnd = 'results';
    try {
        end = await steps.bag();
    } catch (error) {
        steps.failed?.(error);
    }
    if (end === 'gone') return;
    if (await steps.overview(end === 'all')) await steps.finish();
}
