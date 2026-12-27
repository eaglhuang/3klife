/**
 * LifeFestivalPlay — 節慶三選一小互動（純邏輯，不依賴 cc、無顯示文字）
 *
 * 元宵猜燈謎、上巳追花瓣、春耕逛三攤。不給獎勵與好感、不存檔。
 * 燈謎用題庫（festival-riddles-30.json）；圖示湊得齊的題滿 10 題才換新，不足時用表情舊題。
 */
import { unitOf } from './LifeFindButtonLayout';
import type { CityEmote } from './LifeCityQHeadModel';
import type { LifeFestivalId } from './LifeFestival';
import { MINI_BEAT_SEC } from './LifeMiniModel';
import type { MiniBeat } from './LifeMiniModel';
import { LANTERN_RIDDLE_ART, LANTERN_RIDDLE_KEYS } from './cocos/LifeRiddleArt';
import type { RiddleArt } from './cocos/LifeRiddleArt';
import riddleData from '../../../resources/data/festival-riddles-30.json';

/** 等玩家選的秒數；加上反應演出整次在 14 秒內 */
export const FESTIVAL_ASK_SEC = 10;
export const FESTIVAL_REACT_SEC = 2 * MINI_BEAT_SEC + 0.8;

export interface FestivalRiddle { clue: readonly CityEmote[]; answer: CityEmote; wrong: readonly [CityEmote, CityEmote] }

/** 每三題一批；看圖想「接下來會怎樣」 */
export const FESTIVAL_RIDDLES: readonly FestivalRiddle[] = [
    { clue: ['fire', 'fire'], answer: 'sweat', wrong: ['coin', 'music'] },
    { clue: ['hungry', 'hungry'], answer: 'tear', wrong: ['music', 'fire'] },
    { clue: ['scroll', 'scroll'], answer: 'sleep', wrong: ['coin', 'fire'] },
    { clue: ['anger', 'anger'], answer: 'fire', wrong: ['sleep', 'heart'] },
    { clue: ['coin', 'exclaim'], answer: 'starry', wrong: ['tear', 'sleep'] },
    { clue: ['scroll', 'question'], answer: 'dizzy', wrong: ['hungry', 'coin'] },
    { clue: ['heart', 'heart'], answer: 'music', wrong: ['anger', 'tear'] },
    { clue: ['snicker', 'anger'], answer: 'exclaim', wrong: ['sleep', 'hungry'] },
    { clue: ['coin', 'hungry'], answer: 'heart', wrong: ['dizzy', 'sleep'] },
];
const BATCH = 3;

/** 元宵每三個遊戲年才輪到一次，所以按「第幾次元宵」換批 */
export function riddlesOfYear(gameYear: number): readonly FestivalRiddle[] {
    const batches = Math.floor(FESTIVAL_RIDDLES.length / BATCH);
    const i = Math.floor((Math.floor(gameYear) - 1) / 3) % batches;
    const b = (i + batches) % batches;
    return FESTIVAL_RIDDLES.slice(b * BATCH, (b + 1) * BATCH);
}

export interface LanternRiddle { id: string; icons: readonly string[]; options: readonly string[]; answer: string; why: string }

export const LANTERN_RIDDLES: readonly LanternRiddle[] = riddleData.items;

/** 扣住暫不出的題 */
export const HELD_RIDDLE_IDS: readonly string[] = ['rid_24'];

/** 可出題滿這麼多才換新題庫，免得老是那幾題 */
export const LANTERN_MIN_BANK = 10;

/** 沒扣住、且每個圖示都有圖的題 */
export function playableRiddles(art: Readonly<Record<string, RiddleArt>> = LANTERN_RIDDLE_ART): readonly LanternRiddle[] {
    return LANTERN_RIDDLES.filter((r) => HELD_RIDDLE_IDS.indexOf(r.id) < 0 && r.icons.every((i) => !!art[i]));
}

/** 抽一題，排除上一題 */
export function pickRiddle(bank: readonly LanternRiddle[], lastId: string, rnd: () => number): LanternRiddle {
    const rest = bank.filter((r) => r.id !== lastId);
    const list = rest.length > 0 ? rest : bank;
    return list[Math.min(list.length - 1, Math.floor(rnd() * list.length))];
}

/** 翻譯鍵與中文後備 */
export interface RiddleText { key: string; zh: string }

export interface FestivalRound {
    id: LifeFestivalId;
    /** 元宵的謎面 */
    clue: readonly CityEmote[];
    /** 三個按鈕的圖示；上巳是方向箭頭（左、上、右），不用圖示 */
    options: readonly CityEmote[];
    /** 正確的按鈕；-1＝沒有對錯 */
    answer: number;
    /** 題庫燈謎：謎面圖、三個文字選項、答完的解釋（有它時 clue／options 為空） */
    riddle?: { id: string; art: readonly RiddleArt[]; options: readonly RiddleText[]; why: RiddleText };
}

export const STALL_ICONS: readonly CityEmote[] = ['hungry', 'coin', 'music'];

export function festivalRound(id: LifeFestivalId, gameYear: number, played: number, rnd: () => number,
    lastRiddleId = '', art: Readonly<Record<string, RiddleArt>> = LANTERN_RIDDLE_ART): FestivalRound {
    const slot = (): number => Math.min(2, Math.floor(rnd() * 3));
    if (id === 'fest_sp_1') {
        const bank = playableRiddles(art);
        if (bank.length >= LANTERN_MIN_BANK) {
            const q = pickRiddle(bank, lastRiddleId, rnd);
            const keys = LANTERN_RIDDLE_KEYS[q.id];
            const right = q.options.indexOf(q.answer);
            const options = q.options.map((zh, i) => ({ key: keys[i], zh })).filter((_, i) => i !== right);
            const answer = slot();
            options.splice(answer, 0, { key: keys[right], zh: q.answer });
            return {
                id, clue: [], options: [], answer,
                riddle: { id: q.id, art: q.icons.map((i) => art[i]), options, why: { key: keys[3], zh: q.why } },
            };
        }
        const list = riddlesOfYear(gameYear);
        const r = list[played % list.length];
        const answer = slot();
        const options: CityEmote[] = [...r.wrong];
        options.splice(answer, 0, r.answer);
        return { id, clue: r.clue, options, answer };
    }
    if (id === 'fest_sp_2') return { id, clue: [], options: [], answer: slot() };
    return { id, clue: [], options: STALL_ICONS, answer: -1 };
}

/** 花瓣飄移：t 為 0..1 的進度，回傳相對於起點的位移（單位＝飄移距離）；direction 0 左、1 上、2 右 */
export function petalAt(direction: number, t: number, seed: number): { x: number; y: number } {
    const along = Math.max(0, Math.min(1, t));
    const jitter = Math.sin((along * 2 + seed) * Math.PI) * 0.08;
    if (direction === 1) return { x: jitter, y: along };
    return { x: (direction === 0 ? -1 : 1) * along, y: along * 0.25 + jitter };
}

export interface FestivalOutcome {
    /** 全場一起演（猜中燈謎） */
    everyone: boolean;
    beats: readonly MiniBeat[];
}

const beat = (op: string, icon = ''): MiniBeat => ({ a: [op], b: [], ia: icon, ib: '' });

const RIDDLE_WRONG: readonly (readonly MiniBeat[])[] = [
    [beat('fwd', 'exclaim'), beat('squash', 'dizzy')], // 撞上燈籠
    [beat('sway', 'question'), beat('squash', 'sweat')], // 抓頭冒汗
    [beat('back'), beat('squash', 'tear')], // 轉身嘆氣
];

const STALL_SHOWS: readonly (readonly MiniBeat[])[] = [
    [beat('squash', 'hungry'), beat('hop', 'heart')], // 吃食攤：大口嚐、滿足一跳
    [beat('fwd', 'question'), beat('spin', 'coin')], // 雜貨攤：端詳、淘到寶轉圈
    [beat('sway', 'music'), beat('hop2', 'starry')], // 樂攤：跟著搖、蹦跳
];

/** misses＝這次節慶已猜錯幾次（反應輪替用） */
export function festivalOutcome(round: FestivalRound, choice: number, misses: number): FestivalOutcome {
    if (round.id === 'fest_sp_3') return { everyone: false, beats: STALL_SHOWS[choice] };
    const right = choice === round.answer;
    if (round.id === 'fest_sp_1') {
        return right ? { everyone: true, beats: [beat('hop2', 'exclaim'), beat('hop2', 'music')] }
            : { everyone: false, beats: RIDDLE_WRONG[misses % RIDDLE_WRONG.length] };
    }
    return { everyone: false, beats: right ? [beat('sway', 'music'), beat('stretch', 'heart')] : [beat('fwd', 'exclaim'), beat('squash', 'dizzy')] };
}

/** 結果大圖示至少停留的秒數 */
export const FESTIVAL_RESULT_SEC = 1.5;

export interface FestivalPlayRect { x: number; y: number; w: number; h: number }

/** 節慶入口鈕（右下、拇指好按）：直拿橫拿都在信封正上方，右側直排（跳過鈕再疊在上面） */
export function festivalEntryRect(w: number, h: number, bottom: number, mail: FestivalPlayRect | null): FestivalPlayRect {
    const short = Math.min(w, h);
    const portrait = h > w;
    // 直拿縮到 60 CSS px、間距 6：入口鈕頂端要低於人物名牌
    const size = short * (portrait ? 0.155 : 0.18);
    const gap = (portrait ? 6 : 8) * unitOf(w, h);
    if (!mail) return { x: w / 2 - size * 1.1, y: bottom + size * 1.3, w: size, h: size };
    return { x: mail.x + mail.w - size, y: mail.y + mail.h + gap, w: size, h: size };
}

/** 謎面、花瓣與結果圖示放在畫面中央偏上（讓開中段的人與下方按鈕） */
export function festivalStageCenter(h: number): { x: number; y: number } {
    return { x: 0, y: h * 0.08 };
}

/** 解釋至少停留的秒數（約 30 字讀得完） */
export const FESTIVAL_WHY_SEC = 5;

/** 解釋卡：接在對錯大圖示下方、不低於按鈕列底邊（讓開下方功能鈕）；文字可換行 */
export function festivalWhyRect(w: number, h: number, bottom: number): FestivalPlayRect {
    const size = Math.min(w, h);
    const top = festivalStageCenter(h).y - size * 0.22;
    const height = Math.min(size * 0.3, top - bottom);
    return { x: -size * 0.45, y: top - height, w: size * 0.9, h: height };
}

/** 底部三個大按鈕（世界中心為原點、左下角座標）；直拿更大 */
export function festivalButtons(w: number, h: number, bottom: number): FestivalPlayRect[] {
    const size = h > w ? Math.min(w * 0.29, h * 0.18) : h * 0.2;
    const gap = size * 0.12;
    const left = -(3 * size + 2 * gap) / 2;
    return [0, 1, 2].map((i) => ({ x: left + i * (size + gap), y: bottom, w: size, h: size }));
}
