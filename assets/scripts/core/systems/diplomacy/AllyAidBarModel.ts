/**
 * AllyAidBarModel — 戰場底部盟軍列的顯示內容（純邏輯，不依賴 cc）
 *
 * PROG-2-12169（12/09 裁決：盟軍列放畫面底部；規格 §14.4：只顯示、不可拖）。
 * 文字一律 tr(key, zhTW)：翻譯沒補上時先顯示中文；key 與申請在 i18n-requests/PROG-2-12169.json。
 */
import type { AidAllyStatus } from './AllyAidFlow';

export type AllyAidBarPhase = 'waiting' | 'arrived' | 'resting';

export interface AllyAidBarText {
    readonly phase: AllyAidBarPhase;
    readonly key: string;
    readonly zhTW: string;
    /** 依序對應 {0}、{1} */
    readonly args: readonly (string | number)[];
}

const TEXT: Readonly<Record<AllyAidBarPhase, { key: string; zhTW: string }>> = {
    waiting: { key: 'battle.allybar.waiting', zhTW: '盟軍 {0}：第 {1} 回合到場' },
    arrived: { key: 'battle.allybar.arrived', zhTW: '盟軍 {0}：已到場作戰' },
    resting: { key: 'battle.allybar.resting', zhTW: '盟軍 {0}：受傷退場休養' },
};

/** 由戰場事實決定階段：沒到場 = 等待；到場且還有人 = 已到場；到場後全滅 = 休養 */
export function allyAidBarPhase(report: { deployed: boolean; status: AidAllyStatus }): AllyAidBarPhase {
    if (!report.deployed) return 'waiting';
    return report.status === 'defeated' ? 'resting' : 'arrived';
}

export function buildAllyAidBarText(generalName: string, arrivalTurn: number, report: { deployed: boolean; status: AidAllyStatus }): AllyAidBarText {
    const phase = allyAidBarPhase(report);
    const t = TEXT[phase];
    return { phase, key: t.key, zhTW: t.zhTW, args: phase === 'waiting' ? [generalName, arrivalTurn] : [generalName] };
}
