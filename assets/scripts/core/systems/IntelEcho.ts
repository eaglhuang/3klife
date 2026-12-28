/**
 * IntelEcho — 打聽到的情報在別的畫面呼應（純邏輯，只讀本季買過的內容，不改任何數值）。
 * 只用玩家已經知道的事：說得準、且方向是「衝著你」或「想交好」的才標。
 */
import type { IntelMemo } from './IntelService';

export type IntelEchoTone = 'hostile' | 'friendly';

/** 鍵＝勢力 id；只看下一季（鍵「季|勢力」） */
export function intelEchoes(memo: ReadonlyMap<string, IntelMemo>, nextSeason: number): Record<string, IntelEchoTone> {
    const out: Record<string, IntelEchoTone> = {};
    for (const [key, { report }] of Array.from(memo.entries())) {
        if (key !== `${nextSeason}|${report.nationId}` || !report.reliable) continue;
        if (report.direction === 'hostile' || report.direction === 'friendly') out[report.nationId] = report.direction;
    }
    return out;
}
