// @spec-source → 典禮抽籤頁新版型（PROG-2-12462）
/**
 * CeremonyDrawModel — 抽籤頁的資料與階段（純 TS，不依賴 cc）。
 * 籤的內容（等第、兩句籤文、阿米一句話）只吃現有的 YearEndLot（YearEndModel.yearEndLot）；
 * 沒有籤就不畫籤卡，也不能抽。不發獎、不加減任何數值。
 * 階段：idle 只有籤筒與「抽一支」；pop 籤條從筒裡跳出來；lot 翻成大籤。
 */
import type { YearEndLot } from './YearEndModel';
import type { CeremonyDrawT } from './CeremonyDrawText';

export type DrawStage = 'idle' | 'pop' | 'lot';

export interface CeremonyDrawInput {
    stage: DrawStage;
    /** 抽到的籤；stage 為 pop／lot 時才有 */
    lot: YearEndLot | null;
    /** 還能不能抽（沒有籤內容、或宿主規定不能再抽時為 false） */
    canDraw: boolean;
    /** 已經抽了幾支、一年最多幾支（照現有典禮規則由宿主給；年終典禮規則是一年一支）；用完就把「再抽一支」換成「收下」 */
    drawn?: number;
    maxDraws?: number;
    /** 正式圖到了沒（宿主查過資源才設 true）；沒到就用色塊 */
    art?: Partial<Record<'tube' | 'stick' | 'paper', boolean>>;
}

export interface CeremonyDrawView {
    title: string;
    stage: DrawStage;
    tubeLabel: string;
    lot: { grade: string; poem: string[]; sayName: string; say: string } | null;
    /** 主按鈕；pop 階段與不能抽時沒有可按的鈕 */
    button: { action: 'draw' | 'again' | 'keep'; label: string; enabled: boolean } | null;
    art: { tube: boolean; stick: boolean; paper: boolean };
}

export function ceremonyDrawView(input: CeremonyDrawInput, t: CeremonyDrawT): CeremonyDrawView {
    const hasLot = !!input.lot && input.lot.poem.length > 0;
    // 缺籤時退回 idle，不畫空卡
    const stage: DrawStage = input.stage !== 'idle' && !hasLot ? 'idle' : input.stage;
    const lot = stage !== 'idle' && input.lot
        ? { grade: t('ui.cdraw.grade', input.lot.grade), poem: input.lot.poem.slice(0, 2), sayName: input.lot.say ? t('ui.guide.name') : '', say: input.lot.say }
        : null;
    const button = stage === 'pop' ? null
        : stage === 'idle' ? { action: 'draw' as const, label: t('ui.cdraw.btn.draw'), enabled: input.canDraw }
            : input.canDraw && (input.maxDraws === undefined || (input.drawn ?? 1) < input.maxDraws)
                ? { action: 'again' as const, label: t('ui.cdraw.btn.again'), enabled: true }
                : { action: 'keep' as const, label: t('ui.cdraw.btn.keep'), enabled: true };
    return { title: t('ui.cdraw.title'), stage, tubeLabel: t('ui.yearEnd.lot.tube'), lot, button, art: { tube: !!input.art?.tube, stick: !!input.art?.stick, paper: !!input.art?.paper } };
}
