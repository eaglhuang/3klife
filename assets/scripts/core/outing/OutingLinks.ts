/**
 * OutingLinks — 出巡與生活圈／學府的連動（PROG-2-12587，純邏輯，不 import 'cc'）
 *
 * 規則（混合版定案 1220）：
 * - 生活圈技能達標解鎖特殊卡；好友助陣 20%。
 * - 學府因子強化成功率（上限 +10%）；宿敵 25% 機率出現。
 * - 出巡結束 4 格日記（每格 ≤30 字），武將回生活圈冒泡，帶少量技能經驗。
 * - 反差派遣彩蛋：派到對味的反差卡時 35% 機率觸發（張飛查案暴喝）。
 * - 全由種子決定；不新增存檔欄位。
 */
import { OutingCard, OutingCardPool, OutingFamily, contrastCardsFor, hashSeed, seededRandom } from './OutingCardPool';
import type { OutingDistance, OutingStageLog } from './OutingStageFlow';

export const FRIEND_ASSIST_RATE = 0.2;
export const RIVAL_RATE = 0.25;
export const CONTRAST_RATE = 0.35;
export const ACADEMY_BOOST_STEP = 0.02;
export const ACADEMY_BOOST_MAX = 0.10;
export const DIARY_PANELS = 4;
export const DIARY_MAX_CHARS = 30;
export const SKILL_EXP_BY_DISTANCE: Record<OutingDistance, number> = { near: 2, mid: 3, far: 5 };

function roll(seed: string, tag: string): number { return seededRandom(hashSeed(`${seed}#${tag}`))(); }

export interface SkillUnlock { skill: string; level: number; cardId: string }

/** 生活圈技能達標解鎖的特殊卡 id */
export function unlockedSpecialCards(skillLevels: Record<string, number>, unlocks: SkillUnlock[]): string[] {
    return unlocks.filter(u => (skillLevels[u.skill] ?? 0) >= u.level).map(u => u.cardId);
}

/** 好友助陣：20% 機率，由好友名單依種子挑一位；沒有好友就不會有 */
export function friendAssist(seed: string, friends: string[]): string | null {
    if (friends.length === 0) return null;
    if (roll(seed, 'friend') >= FRIEND_ASSIST_RATE) return null;
    return friends[Math.min(friends.length - 1, Math.floor(roll(seed, 'friendPick') * friends.length))];
}

/** 學府因子強化：每級 +2%，上限 +10% */
export function academyBoost(factorLevel: number): number {
    return Math.min(ACADEMY_BOOST_MAX, Math.max(0, factorLevel) * ACADEMY_BOOST_STEP);
}

/** 宿敵出現：25% 機率，從宿敵名單挑一位 */
export function rivalAppears(seed: string, rivals: string[]): string | null {
    if (rivals.length === 0) return null;
    if (roll(seed, 'rival') >= RIVAL_RATE) return null;
    return rivals[Math.min(rivals.length - 1, Math.floor(roll(seed, 'rivalPick') * rivals.length))];
}

/** 反差派遣彩蛋：派到對味的反差卡才可能觸發 */
export function contrastEgg(pool: OutingCardPool, seed: string, family: OutingFamily, generalName: string, archetypes: string[]): OutingCard | null {
    const cands = contrastCardsFor(pool, { family, generalNames: [generalName], archetypes });
    if (cands.length === 0 || roll(seed, 'contrast') >= CONTRAST_RATE) return null;
    return cands[Math.min(cands.length - 1, Math.floor(roll(seed, 'contrastPick') * cands.length))];
}

export interface DiaryPanel { index: number; text: string }

function clip(s: string): string { return s.length > DIARY_MAX_CHARS ? s.slice(0, DIARY_MAX_CHARS - 1) + '…' : s; }

/** 出巡日記 4 格：抵達、途中、高潮（最後一段）、收尾；每格 ≤30 字 */
export function buildDiary(general: string, placeName: string, log: OutingStageLog[]): DiaryPanel[] {
    const wins = log.filter(l => l.success).length;
    const last = log[log.length - 1];
    const texts = [
        `${general}抵達${placeName}。`,
        log.length > 1 ? `一路上遇到${log.length}件事，成了${wins}件。` : `在${placeName}遇上一件事。`,
        last ? (last.success ? `最後一關漂亮過關！` : `最後一關吃了點虧……`) : `平安無事。`,
        wins === log.length ? `${general}滿載而歸。` : `${general}帶著故事回家。`,
    ];
    return texts.map((t, i) => ({ index: i, text: clip(t) }));
}

/** 回生活圈冒泡一句（≤30 字） */
export function returnBubble(general: string, placeName: string, perfect: boolean): string {
    return clip(perfect ? `${placeName}那趟太痛快了，${general}還想再去！` : `${placeName}那趟有點驚險，下次我準備好再去。`);
}

/** 出巡帶回的技能經驗：依距離，數量很少 */
export function skillExpReward(distance: OutingDistance): number {
    return SKILL_EXP_BY_DISTANCE[distance];
}
