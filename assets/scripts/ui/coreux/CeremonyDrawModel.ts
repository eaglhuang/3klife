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
}

export interface CeremonyDrawView {
    title: string;
    stage: DrawStage;
    tubeLabel: string;
    lot: { grade: string; poem: string[]; sayName: string; say: string } | null;
    /** 主按鈕；pop 階段與不能抽時沒有可按的鈕 */
    button: { action: 'draw' | 'again'; label: string; enabled: boolean } | null;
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
            : input.canDraw ? { action: 'again' as const, label: t('ui.cdraw.btn.again'), enabled: true } : null;
    return { title: t('ui.cdraw.title'), stage, tubeLabel: t('ui.yearEnd.lot.tube'), lot, button };
}
