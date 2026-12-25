/**
 * IntelWarRng — 每一次擲骰都有自己的名字（純邏輯）。
 *
 * 用「戰鬥種子＋擲骰名稱」各開一條亂數，不共用游標：玩家中途停下來選「破解／將計就計」、
 * 或多一次少一次擲骰，都不會影響別的骰子，伺服器拿同一個種子與指令就能重演。
 */
import { SeededRandom } from '../SeededRandom';

export type IntelWarRoll = (label: string) => number;

/** FNV-1a（32 位元整數運算） */
function hashText(text: string): number {
    let h = 0x811c9dc5;
    for (let i = 0; i < text.length; i++) {
        h ^= text.charCodeAt(i);
        h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h >>> 0;
}

/** seed 必須是 0～4294967295 的整數；回傳值落在 [0,1) */
export function createIntelWarRoll(seed: number): IntelWarRoll {
    if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) throw new Error(`[IntelWar] 種子不合法：${seed}`);
    return (label) => new SeededRandom(hashText(`${seed}|intel-war|${label}`)).next();
}
