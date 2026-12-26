// @spec-source → 生活技能專屬玩法企劃表；PROG-2-12179
/**
 * PlayWorkOutput — 專屬玩法結果 → 成品（作品）的純邏輯換算（不依賴 cc）
 *
 * 成品表走 life-skill-works.json：成功依技能等級取對應階（tierByLevel），平手只做出第 1 階，失敗沒有成品。
 * 分數決定品質：玩法加成越高品質越好，階數越高底分越高。
 */
import worksData from '../../../../resources/data/life-skill-works.json';
import type { PlayResult } from './SkillPlayTypes';
import { isAdultId, mentionsBrew } from '../../systems/AdultGate';

export interface PlayWorkOutput {
    readonly workId: string;
    readonly nameKey: string;
    /** 成品表上的中文名（沒有語系檔時的後備） */
    readonly name: string;
    readonly tier: number;
    readonly score: number;
}

interface WorkRow { tier: number; id: string; name: string; nameKey: string }
interface WorksFile { tierByLevel: Record<string, number>; skills: Record<string, { works: WorkRow[] }> }
const DATA = worksData as unknown as WorksFile;

/** 這局玩法做出什麼成品；失敗或該技能沒有成品表回 null */
export function playWorkOutput(skillId: string, r: Pick<PlayResult, 'outcome' | 'bonusRatio'>, level: number, generalId?: string): PlayWorkOutput | null {
    if (r.outcome !== 'success' && r.outcome !== 'draw') return null;
    const rows = DATA.skills[skillId]?.works;
    if (!rows || rows.length === 0) return null;
    const byLevel = DATA.tierByLevel[String(Math.max(0, Math.floor(level)))] ?? (level >= 5 ? 4 : 1);
    const tier = r.outcome === 'draw' ? 1 : Math.max(1, Math.min(rows.length, byLevel));
    let row = rows.find((w) => w.tier === tier) ?? rows[0];
    // 未成年做不出酒：往下找最高的非酒作品；分數仍照原本的階算
    if (generalId !== undefined && !isAdultId(generalId) && mentionsBrew(row.name)) {
        const dishes = rows.filter((w) => !mentionsBrew(w.name) && w.tier <= tier).sort((x, y) => y.tier - x.tier);
        if (dishes.length === 0) return null;
        row = dishes[0];
    }
    const ratio = Math.max(0, Math.min(1, r.bonusRatio));
    const score = Math.round(10 + ratio * 40 + tier * 5 + (r.outcome === 'success' ? 5 : 0));
    return { workId: row.id, nameKey: row.nameKey, name: row.name, tier: row.tier, score };
}
