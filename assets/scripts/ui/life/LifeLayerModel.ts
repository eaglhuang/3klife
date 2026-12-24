/**
 * LifeLayerModel — 生活圈第一層（全市）與第二層（區）的純邏輯，不依賴 cc
 *  - 區的清單在 data/life-districts.json（之後加區只加資料）。
 *  - 第一層的小人頭不走動：位置只由「在哪一區」決定，換地點才會變。
 */

/** 後山、河邊的灰階暫代底開關。正式底圖到位前保持關閉，玩家進不去 */
import type { GreetMood } from '../../core/life/LifeGreetLine';
import type { CityEmote } from './LifeCityQHeadModel';
export const LIFE_GRAY_DISTRICTS = false;

export interface LifeDistrict {
    readonly id: string;
    readonly kind: 'market_map' | 'gray';
    readonly ready: boolean;
    readonly zoneId?: string;
    readonly titleKey: string;
    readonly zh: string;
    readonly scenes: readonly string[];
}

/** 一位要畫在第一、二層的重要武將 */
export interface LayerPerson {
    readonly id: string;
    readonly realId: string;
    readonly name: string;
    readonly female: boolean;
    /** 目前所在場景與那裡的名字 */
    readonly sceneId: string;
    readonly place: string;
    readonly activity: string;
    /** resources 路徑（含 /texture）；沒圖＝null */
    readonly avatar: string | null;
    /** 打招呼同一套心情規則（greetMoodOf）；沒給就不畫心情圖 */
    readonly mood?: GreetMood;
}

/** 心情 → 狀態卡上的表情圖（沿用城市小人的表情貼圖） */
export const MOOD_EMOTE: Readonly<Record<GreetMood, CityEmote>> = {
    warm: 'heart',
    angry: 'anger',
    drunk: 'dizzy',
    cold: 'sweat',
    neutral: 'music',
};

/** 五維欄位名（英文，與學府 AcademyStatKey 一致） */
export type LifeTone = 'str' | 'int' | 'lea' | 'pol' | 'cha';

/** 色票 ui-palette.json 的 D 套五維鍵仍是中文（資料值，來源檔不改）；這裡做對應 */
const PALETTE_TONE_KEY: Readonly<Record<LifeTone, string>> = {
    str: '武',
    int: '智',
    lea: '統',
    pol: '政',
    cha: '魅',
};

/** 活動 → 五維欄位名 */
const ACTIVITY_TONE: Readonly<Record<string, LifeTone>> = {
    train: 'str',
    quarrel: 'str',
    read: 'int',
    tea: 'pol',
    idle: 'pol',
    sleep: 'lea',
    drink: 'cha',
    reconcile: 'cha',
};

export function activityTone(activity: string): LifeTone {
    return ACTIVITY_TONE[activity] ?? ACTIVITY_TONE.idle;
}

/** 五維欄位名 → 色票 D 套五維的中文鍵 */
export function paletteToneKey(tone: LifeTone): string {
    return PALETTE_TONE_KEY[tone];
}

/** 玩家進得去的區：有正式底圖的，或開關打開時全部 */
export function enterableDistricts(all: readonly LifeDistrict[], gray: boolean = LIFE_GRAY_DISTRICTS): LifeDistrict[] {
    return all.filter((d) => d.ready || gray);
}

/** 場景屬於城市圖的哪一區（與 LifeCityZones.zoneOfSpot 同規則） */
export function zoneOfScene(sceneId: string): string {
    const prefix = sceneId.split('_')[0];
    return prefix === 'craft' ? 'mkt' : prefix;
}

export function inDistrict(d: LifeDistrict, sceneId: string): boolean {
    return d.scenes.indexOf(sceneId) >= 0 || (!!d.zoneId && zoneOfScene(sceneId) === d.zoneId);
}

const ACTIVITIES = ['sleep', 'train', 'drink', 'read', 'tea', 'idle', 'quarrel', 'reconcile'];

/** 「正在做什麼」整句翻譯鍵；參數＝地點（中文後備在 cocos 端） */
export function doingText(activity: string, place: string, tr: (key: string, ...args: string[]) => string): string {
    const act = ACTIVITIES.indexOf(activity) >= 0 ? activity : 'idle';
    return tr(`life.layers.doing.${act}`, place);
}

/** 只在有人換地點（或名單變了）時不同 */
export function placeSignature(people: readonly LayerPerson[]): string {
    return people.map((p) => `${p.id}@${p.sceneId}`).sort().join('|');
}

/** 區塊範圍：左下角與寬高（像素） */
export interface ZoneRect { readonly id: string; readonly x: number; readonly y: number; readonly w: number; readonly h: number }
export interface Pin<T> { readonly person: T; readonly x: number; readonly y: number }

/**
 * 第一層的站位：同一區的人照 id 排成置中的格子（中心座標）。
 * 區塊放不下的人不畫（仍可用找人）。沒有對應區塊的人也不畫。
 */
export function placePins<T extends { readonly id: string; readonly sceneId: string }>(
    people: readonly T[], zones: readonly ZoneRect[], size: number,
): Pin<T>[] {
    const out: Pin<T>[] = [];
    const cellW = size * 1.15;
    const cellH = size * 1.25;
    for (const z of zones) {
        const here = people.filter((p) => zoneOfScene(p.sceneId) === z.id).slice().sort((a, b) => (a.id < b.id ? -1 : 1));
        const cols = Math.max(1, Math.floor(z.w / cellW));
        const rows = Math.max(1, Math.floor(z.h / cellH));
        const list = here.slice(0, cols * rows);
        const used = Math.ceil(list.length / cols);
        list.forEach((person, i) => {
            const row = Math.floor(i / cols);
            const inRow = Math.min(cols, list.length - row * cols);
            out.push({
                person,
                x: z.x + z.w / 2 + (i % cols - (inRow - 1) / 2) * cellW,
                y: z.y + z.h / 2 + ((used - 1) / 2 - row) * cellH,
            });
        });
    }
    return out;
}
