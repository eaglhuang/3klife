/**
 * AmiLetterBagModel — 阿米名帖演出的狀態與順序（純邏輯，不依賴 cc）。
 * 抽到誰、順序、機率與保底在進來之前就決定好了；這裡只記哪幾封打開過，不改結果。
 */
export interface AmiLetter {
    readonly id: string;
    readonly name: string;
    readonly rarity: string;
}

/** 阿米三句（翻譯申請 PROG-ten-after-turban-1228b 定稿）：名帖登場、開拆前、十封拆完。顯示在名帖畫面內，不另開窗 */
export const AMI_TEN_LINES = {
    arrive: { key: 'story.first_year.ami_ten.arrive', zhTW: '哎喲！我的信！別踩別踩，那幾封全是給你的！' },
    open: { key: 'story.first_year.ami_ten.open', zhTW: '你打贏黃巾，名聲傳開啦！十封名帖都找你，快拆！' },
    done: { key: 'story.first_year.ami_ten.done', zhTW: '信送到啦！往後有人想找你，還是我跑腿。記得留碗麵給我！' },
} as const;

export type AmiLineId = keyof typeof AMI_TEN_LINES;

/** 信袋此刻該講哪幾句：一封都沒開＝登場＋開拆前；開到一半＝開拆前；全開了＝拆完。翻不出字（空字串）的句子直接拿掉，不留空行 */
export function amiBagLines(openCount: number, total: number, tr: (key: string, zhTW: string) => string): string[] {
    const ids: AmiLineId[] = openCount >= total ? ['done'] : openCount === 0 ? ['arrive', 'open'] : ['open'];
    return ids.map((id) => tr(AMI_TEN_LINES[id].key, AMI_TEN_LINES[id].zhTW)).filter((line) => line !== '');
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
