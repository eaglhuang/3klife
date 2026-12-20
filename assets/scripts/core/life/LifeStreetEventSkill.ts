/**
 * LifeStreetEventSkill — 街頭事件 effect.skill.id 解析（issue：14 個 id 不是技能）。
 * 資料裡寫的是「分類」（food/music/martial/market/letters）或「標籤」（social/caring/patience…），
 * 不是技能 id；直接送進 applyLifeSkillPractice 會被擋（invalidSkill）卻已扣掉季練習次數。
 * 解析規則：技能 id → 原樣；分類 → 該分類第一個可練技能；標籤 → 第一個帶該標籤的可練技能；都沒有 → undefined（呼叫端略過）。
 */
import { DEFAULT_LIFE_CATALOG } from './LifeSkillCatalog';
import type { LifeSkillCatalogFile } from './LifeSkillCatalog';
import { DEFAULT_LIFE_SKILLS, findLifeSkillDef } from './LifeSkills';
import type { LifeSkillsConfig } from './LifeSkills';

export function resolveStreetEventSkillId(
    id: string,
    catalog: LifeSkillCatalogFile = DEFAULT_LIFE_CATALOG,
    cfg: LifeSkillsConfig = DEFAULT_LIFE_SKILLS,
): string | undefined {
    if (findLifeSkillDef(cfg, id)) return id;
    const practicable = (skillId: string): boolean => !!findLifeSkillDef(cfg, skillId);
    const byCategory = catalog.skills.find((s) => s.category === id && practicable(s.id));
    if (byCategory) return byCategory.id;
    const byTag = catalog.skills.find((s) => s.tags.includes(id) && practicable(s.id));
    return byTag?.id;
}
