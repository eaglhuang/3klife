/**
 * LifeFestival — 遊戲內季節的節慶（純邏輯，不依賴 cc、無顯示文字）
 *
 * 一季只辦一個，依遊戲年份輪流；現在只做春季三個。只辦每季開頭 FESTIVAL_DAYS 個生活日（每日 7 時段）。
 * 現實日期撞到節慶或換季日（festival-calendar.json）時以現實日期為準，本季節慶整個讓位。
 * 不給獎勵、不寫台詞、不存檔。
 */
import { dayOfSeq } from '../../core/life/LifeClock';
import { festiveKeyOf } from '../../core/dialogue/FestiveLineService';
import type { AmbientKind } from '../../core/systems/AmbientWeatherFx';
import type { MiniBeat, MiniTimedItem } from './LifeMiniModel';

export type LifeFestivalId = 'fest_sp_1' | 'fest_sp_2' | 'fest_sp_3';
export type FestivalArt = 'lantern' | 'flag' | 'stall';

/** 依季序（1 春～4 冬）的輪流名單；沒列的季節不辦 */
const BY_SEASON: Readonly<Record<number, readonly LifeFestivalId[]>> = { 1: ['fest_sp_1', 'fest_sp_2', 'fest_sp_3'] };

export const FESTIVAL_DAYS = 3;

/** slotSeq＝本季內從 0 累計的時段序號 */
export function lifeFestivalOf(gameYear: number, seasonIndex: number, today: Date, slotSeq: number): LifeFestivalId | null {
    const list = BY_SEASON[seasonIndex];
    if (!list || dayOfSeq(slotSeq) >= FESTIVAL_DAYS) return null;
    if (festiveKeyOf({ year: today.getFullYear(), month: today.getMonth() + 1, day: today.getDate() })) return null;
    const i = (Math.floor(gameYear) - 1) % list.length;
    return list[(i + list.length) % list.length];
}

/** 節慶日的天氣粒子；空陣列＝指定晴天 */
export const FESTIVAL_WEATHER: Readonly<Record<LifeFestivalId, readonly AmbientKind[]>> = {
    fest_sp_1: [],
    fest_sp_2: ['sakura'],
    fest_sp_3: [],
};

const beat = (a: string[], b: string[] = [], ia = '', ib = ''): MiniBeat => ({ a, b, ia, ib });
const act = (id: string, actors: 1 | 2, roles: MiniTimedItem['roles'], beats: MiniBeat[]): MiniTimedItem =>
    ({ id, actors, roles, cooldownSec: 40, beats });

/** 節慶動作，交給既有小互動播放器演 */
export const FESTIVAL_ACTS: Readonly<Record<LifeFestivalId, readonly MiniTimedItem[]>> = {
    fest_sp_1: [
        // 排隊提燈遊行；後面那位走太近，撞上彈開
        act('fest_sp_1_parade', 2, ['Playful', 'Wise'], [
            beat(['fwd'], ['fwd'], 'music', 'music'), beat(['still'], ['chase'], '', 'exclaim'), beat(['squash'], ['ret', 'squash'], 'sweat', 'dizzy'),
        ]),
        act('fest_sp_1_gaze', 1, ['Wise'], [beat(['stretch'], [], 'starry'), beat(['stretch'], [], 'starry'), beat(['still'])]),
        act('fest_sp_1_guess', 1, ['Playful'], [beat(['sway'], [], 'question'), beat(['still'], [], 'question'), beat(['hop2'], [], 'exclaim')]),
    ],
    fest_sp_2: [
        act('fest_sp_2_stroll', 2, ['Wise', 'Brave'], [beat(['fwd'], ['fwd']), beat(['sway'], ['sway'], 'music', 'music'), beat(['ret'], ['ret'])]),
        act('fest_sp_2_scent', 1, ['Wise'], [beat(['sway'], [], 'music'), beat(['stretch']), beat(['sway'], [], 'heart')]),
        act('fest_sp_2_greet', 2, ['Loyal', 'Brave'], [beat(['back'], ['back']), beat(['face'], ['face']), beat(['hop'], ['hop'], 'heart', 'heart')]),
    ],
    fest_sp_3: [
        // 市口停步朝天連跳兩下祈豐
        act('fest_sp_3_pray', 1, ['Loyal'], [beat(['still']), beat(['stretch'], [], 'starry'), beat(['hop2'], [], 'exclaim')]),
        act('fest_sp_3_rush', 1, ['Playful'], [beat(['fwd'], [], 'coin'), beat(['ret', 'ret']), beat(['fwd'], [], 'hungry')]),
        act('fest_sp_3_peek', 1, ['Playful'], [beat(['fwd'], [], 'question'), beat(['squash']), beat(['squash'], [], 'coin')]),
    ],
};

export interface FestivalDecorItem { art: FestivalArt; x: number; y: number; w: number; h: number }

/**
 * 街景布置的擺放（世界座標，中心為原點；x 是中心、y 是底邊）。
 * 元宵掛一排燈籠；上巳沿街插旗；春耕擺攤。
 */
export function festivalDecor(
    id: LifeFestivalId, ground: { x: number; y: number; w: number; h: number }, viewH: number,
): FestivalDecorItem[] {
    const spread = (art: FestivalArt, w: number, h: number, y: number, gap: number): FestivalDecorItem[] => {
        const n = Math.max(1, Math.floor(ground.w / gap));
        const step = ground.w / n;
        return Array.from({ length: n }, (_, i) => ({ art, x: ground.x + step * (i + 0.5), y, w, h }));
    };
    const back = ground.y + ground.h;
    if (id === 'fest_sp_1') {
        const h = viewH * 0.12;
        const w = h * 200 / 240;
        return spread('lantern', w, h, viewH * 0.22, w * 1.4);
    }
    if (id === 'fest_sp_2') return spread('flag', viewH * 0.1, viewH * 0.1, back, viewH * 0.3);
    return spread('stall', viewH * 0.17, viewH * 0.17, back, viewH * 0.4);
}
