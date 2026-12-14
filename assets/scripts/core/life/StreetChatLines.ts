/**
 * StreetChatLines.ts — 街上相遇聊天台詞（PROG-2-12180，純函式，不依賴 cc）
 *
 * 兩位武將相遇、沒有劇本對話時，用已量產的生活技能台詞（data/life-skill-lines，每武將每技能 start/good/fail_or_idle）
 * 湊成 2～3 句：甲開場（start）→ 乙接話（good）→ 甲收尾（good）。技能檔由 LifeSkillLineService 懶載入，這裡只負責挑與組。
 */
import type { LifeSkillLineKind } from '../dialogue/LifeSkillLineService';

/** 台詞來源（LifeSkillLineService 即符合） */
export interface ChatLineSource {
    lineFor(generalId: string, skillId: string, kind: LifeSkillLineKind): string;
}

export interface ChatLine { who: 0 | 1; text: string }

/** 街上聊天會用到的技能（先預載這幾個；與市井生活相關） */
export const STREET_CHAT_SKILLS: readonly string[] = ['street_stall', 'trading', 'cooking_brew', 'music_tea', 'storytelling', 'chess_art'];

/** 依種子挑一個聊天技能（確定性） */
export function pickChatSkill(seed: number, skills: readonly string[] = STREET_CHAT_SKILLS): string {
    return skills[Math.abs(Math.floor(seed)) % skills.length];
}

/** 組聊天句：甲 start、乙 good、甲 good；空字串濾掉，不足 2 句回 null（呼叫端退回劇本對話） */
export function buildSkillChat(source: ChatLineSource, lifeIdA: string, lifeIdB: string, skillId: string): ChatLine[] | null {
    const raw: ChatLine[] = [
        { who: 0, text: source.lineFor(lifeIdA, skillId, 'start').trim() },
        { who: 1, text: source.lineFor(lifeIdB, skillId, 'good').trim() },
        { who: 0, text: source.lineFor(lifeIdA, skillId, 'good').trim() },
    ];
    const lines = raw.filter((l) => l.text.length > 0);
    return lines.length >= 2 ? lines : null;
}
