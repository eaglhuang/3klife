// @spec-source → Q版生活技能與生活白因子同好相性規格書 QLIFE-03 §6（doc_spec_1499）；PROG-2-10319
/**
 * LifeSkillPresenter.ts — 人物頁「生活技能」列與儀式「同道中人」提示的顯示資料（純邏輯，不依賴 cc）
 *
 * 職責：把技能經驗換成顯示列（名稱 key、等級、經驗條比例、愛好、可傳承白因子），組出同道中人詳情列。
 * 不負責：節點繪製與 i18n 字串取得（呼叫端用 key 查表；文字不得含「AI」「系統」）。
 */
import { DEFAULT_LIFE_SKILLS, DEFAULT_LINEAGE_COMPAT, expOfLevel, levelOfExp, lifeHobbyCompat } from '../../core/life/LifeSkills';
import type { LifeSkillsConfig, LineageCompatConfig } from '../../core/life/LifeSkills';

export interface LifeSkillRow {
    skillId: string;
    nameKey: string;
    level: number;
    levelNameKey: string;
    /** 0～1：目前等級到下一級的進度；滿級為 1。 */
    progress: number;
    hobby: boolean;
    /** Lv ≥ whiteFactorMinLv 時顯示可傳承的白因子名 key。 */
    factorNameKey: string | null;
}

export const LEVEL_NAME_KEYS = ['', 'life.skill.lv1', 'life.skill.lv2', 'life.skill.lv3', 'life.skill.lv4', 'life.skill.lv5'];

/** 人物頁生活技能列；Lv0 不顯示。 */
export function buildSkillRows(
    exps: Record<string, number>, hobby: string[], cfg: LifeSkillsConfig = DEFAULT_LIFE_SKILLS,
): LifeSkillRow[] {
    const rows: LifeSkillRow[] = [];
    for (const s of cfg.skills) {
        const exp = exps[s.id] ?? 0;
        const lv = levelOfExp(cfg, exp);
        if (lv <= 0) continue;
        let progress = 1;
        if (lv < cfg.maxLevel) {
            const lo = expOfLevel(cfg, lv), hi = expOfLevel(cfg, lv + 1);
            progress = Math.max(0, Math.min(1, (exp - lo) / (hi - lo)));
        }
        rows.push({
            skillId: s.id, nameKey: s.nameKey, level: lv, levelNameKey: LEVEL_NAME_KEYS[lv], progress,
            hobby: hobby.indexOf(s.id) >= 0,
            factorNameKey: lv >= cfg.whiteFactorMinLv ? s.factorNameKey : null,
        });
    }
    return rows.sort((a, b) => b.level - a.level);
}

export interface PeerHintView {
    skillNameKey: string;
    bonus: number;
    /** 詳情列 i18n key（參數：{0} 技能名、{1} 加成字串如 +0.06）。 */
    detailKey: 'life.skill.peer.detail';
    /** 引導官提示 key（參數：{0} 引導官名＝ui.guide.name、{1} 技能名）。 */
    guideLineKey: 'life.skill.peer.guide';
    guideNameKey: 'ui.guide.name';
}

/** 儀式選傳承師時的「同道中人」提示；沒有同好回 null。 */
export function buildPeerHint(
    a: Record<string, number>, b: Record<string, number>,
    cfg: LifeSkillsConfig = DEFAULT_LIFE_SKILLS, compat: LineageCompatConfig = DEFAULT_LINEAGE_COMPAT,
): PeerHintView | null {
    const h = lifeHobbyCompat(cfg, compat, a, b);
    if (!h) return null;
    const s = cfg.skills.find(x => x.id === h.skillId)!;
    return { skillNameKey: s.nameKey, bonus: h.bonus, detailKey: 'life.skill.peer.detail', guideLineKey: 'life.skill.peer.guide', guideNameKey: 'ui.guide.name' };
}

export function formatBonus(b: number): string { return `${b >= 0 ? '+' : '-'}${Math.abs(b).toFixed(2)}`; }
