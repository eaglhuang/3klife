/**
 * LifeLocalResidents — 街上缺人時補哪些本地街坊（純函式，不依賴 cc、不存檔）。
 * 只回答「誰、幾點、在哪」；畫面、大頭、走動與台詞由畫面端決定。
 * 名冊與作息沿用 life-town-residents.json（LifeTownResidents），遊歷人物沿用 LifeWanderers。
 */
import { isAmiAppeared } from '../systems/AmiPresence';
import { townResidentsAt } from './LifeTownResidents';
import { wanderersInCity } from './LifeWanderers';
import { makeRng } from './LifeSeedRng';

export interface LocalResidentsQuery {
    readonly cityId: string;
    /** 遊戲日序（整數）；同一天同一座城的挑人順序固定 */
    readonly day: number;
    /** 時段 1～7（同 LifeClock） */
    readonly slot: number;
    /** 街上還空幾個位子（諸侯、出征中武將排除後由呼叫端算）；0 以下不補 */
    readonly vacancies: number;
    /** 遊戲累計季數（街坊登場季、遊歷人物所在城） */
    readonly seasonsElapsed: number;
    /** 只要這些場景（某一條街）；不給＝全城 */
    readonly scenes?: readonly string[];
    /** 不該再出現的人（已在街上、在麾下、被俘；街坊與遊歷人物都算） */
    readonly away?: ReadonlySet<string>;
    /** 遊歷人物有沒有 Q 版圖；沒有圖的不上街。不給＝都沒有 */
    readonly hasArt?: (id: string) => boolean;
}

export interface LocalResident {
    readonly id: string;
    readonly scene: string;
    readonly slot: number;
    readonly kind: 'resident' | 'wanderer';
    /** 翻譯鍵；遊歷人物用武將名，這裡不給 */
    readonly nameKey?: string;
    readonly roleKey?: string;
}

/** 遊歷人物白天出沒的地方與時段 */
const WANDERER_SCENES: readonly string[] = ['mkt_street', 'mkt_teahouse'];
const WANDERER_LAST_SLOT = 5;

export function localResidentsAt(q: LocalResidentsQuery): LocalResident[] {
    const room = Math.floor(q.vacancies);
    if (!(room > 0) || !(q.slot >= 1 && q.slot <= 7)) return [];
    const inScope = (scene: string): boolean => !q.scenes || q.scenes.indexOf(scene) >= 0;
    // 直接用雜湊排序會讓編號相鄰的人成串，取亂數器第一個值打散
    const order = (id: string): number => makeRng(`${q.cityId}|${q.day}|${id}`)();
    const byOrder = (a: LocalResident, b: LocalResident): number => order(a.id) - order(b.id) || (a.id < b.id ? -1 : 1);

    const wanderers: LocalResident[] = q.slot > WANDERER_LAST_SLOT ? [] : wanderersInCity(q.cityId, q.seasonsElapsed, q.away)
        .filter((id) => q.hasArt?.(id) === true)
        .map((id): LocalResident => ({ id, scene: WANDERER_SCENES[Math.floor(order(id) * WANDERER_SCENES.length)], slot: q.slot, kind: 'wanderer' }))
        .filter((w) => inScope(w.scene))
        .sort(byOrder);
    const residents: LocalResident[] = townResidentsAt(q.slot, q.seasonsElapsed)
        .filter((r) => inScope(r.scene) && !q.away?.has(r.id) && (r.name !== '阿米' || isAmiAppeared()))
        .map((r): LocalResident => ({ id: r.id, scene: r.scene, slot: q.slot, kind: 'resident', nameKey: `life.resident.${r.id}.name`, roleKey: `life.resident.${r.id}.role` }))
        .sort(byOrder);
    return wanderers.concat(residents).slice(0, room);
}
