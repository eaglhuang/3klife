// @spec-source → 武將生活系統；PROG-2-11915
/**
 * LifeSkillArtPopupModel — 練習成功後彈出的技能插圖卡資料（純邏輯，不依賴 cc）
 *
 * 路徑一律走既有 LifeSkillArtPaths（life/skill-art/popups/<id>）；缺圖走 LifeSkillArtFallback 文字徽章。
 */
import { hasSkillPopupArt, skillPopupArtPath } from '../../core/life/LifeSkillArtPaths';
import { skillArtBadge } from '../../core/life/LifeSkillArtFallback';
import type { SkillArtBadge } from '../../core/life/LifeSkillArtFallback';

export interface SkillArtPopupView {
    skillId: string;
    /** 插圖 resources 路徑；無圖為 null，卡面顯示徽章 */
    artPath: string | null;
    /** 技能名 i18n 鍵 */
    nameKey: string;
    /** 升級時的副標鍵；未升級為 null */
    subtitleKey: string | null;
    badge: SkillArtBadge;
}

/** 只有練習成功存檔才彈卡 */
export function shouldShowSkillArtPopup(out: { ok: boolean }): boolean {
    return out.ok === true;
}

/** 技能名首字用已翻譯名稱；category 決定徽章色 */
export function buildSkillArtPopup(input: { skillId: string; name: string; category: string; leveledUp: boolean }): SkillArtPopupView {
    return {
        skillId: input.skillId,
        artPath: hasSkillPopupArt(input.skillId) ? skillPopupArtPath(input.skillId) : null,
        nameKey: `life.skill.${input.skillId}`,
        subtitleKey: input.leveledUp ? 'life.practice.result.levelUp' : null,
        badge: skillArtBadge({ name: input.name, skillId: input.skillId, category: input.category }),
    };
}

/** 從技能目錄查類別；查不到回空字串（徽章走中性色） */
export function findLifeSkillCategory(skills: ReadonlyArray<{ id: string; category: string }>, skillId: string): string {
    return skills.find((s) => s.id === skillId)?.category ?? '';
}
