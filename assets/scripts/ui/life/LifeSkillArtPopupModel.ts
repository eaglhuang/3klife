/**
 * LifeSkillArtPopupModel.ts — 生活技能彈出插圖卡的純邏輯（不依賴 cc，可單元測試）
 *
 * - 練習結算成功時彈出一張卡：技能名、一句台詞（取自 life-skill-lines）、插圖。
 * - 插圖路徑規則：resources/textures/life-skill-art/<skillId>（resources.load 用的路徑不含副檔名）。
 * - 路徑總表 resources/data/life-skill-art.json 由 tools_node/gen-life-skill-art.js 從
 *   life-skill-catalog.json 產生；hasArt 由產生時檢查圖檔是否存在。
 * - 沒有圖（hasArt=false，或載入失敗）時，卡面改用 LifeSkillArtFallback 的「技能名首字＋類別色塊」佔位。
 */
import { skillArtBadge } from '../../core/life/LifeSkillArtFallback';
import type { SkillArtBadge } from '../../core/life/LifeSkillArtFallback';

/** 插圖資源目錄（相對 assets/resources） */
export const SKILL_ART_RESOURCE_DIR = 'textures/life-skill-art';

/** 技能代號格式：小寫字母開頭，後接小寫字母、數字、底線 */
const SKILL_ID_PATTERN = /^[a-z][a-z0-9_]*$/;

export interface SkillArtEntry {
    skillId: string;
    category: string;
    /** resources 內的路徑（不含副檔名），例：textures/life-skill-art/fishing */
    path: string;
    /** 產生時圖檔是否存在；false 時直接顯示佔位，不嘗試讀檔 */
    hasArt: boolean;
}

export interface SkillArtTable {
    schema: string;
    dir: string;
    skills: SkillArtEntry[];
}

export const SKILL_ART_TABLE_SCHEMA = 'life-skill-art.v1';

/** 技能代號 → 插圖路徑；代號不合法回傳 null（不產生路徑、不讀檔）。 */
export function skillArtResourcePath(skillId: string): string | null {
    const id = (skillId ?? '').trim();
    if (!SKILL_ID_PATTERN.test(id)) return null;
    return `${SKILL_ART_RESOURCE_DIR}/${id}`;
}

/**
 * 驗證並正規化總表 JSON。格式錯誤時回傳 null，呼叫端走佔位即可，不拋錯。
 * 只保留代號合法、路徑與規則一致的列。
 */
export function parseSkillArtTable(raw: unknown): SkillArtTable | null {
    if (!raw || typeof raw !== 'object') return null;
    const obj = raw as Partial<SkillArtTable>;
    if (obj.schema !== SKILL_ART_TABLE_SCHEMA || !Array.isArray(obj.skills)) return null;
    const skills: SkillArtEntry[] = [];
    for (const row of obj.skills) {
        if (!row || typeof row !== 'object') continue;
        const r = row as Partial<SkillArtEntry>;
        const expected = skillArtResourcePath(r.skillId ?? '');
        if (expected === null || r.path !== expected) continue;
        skills.push({
            skillId: r.skillId as string,
            category: typeof r.category === 'string' ? r.category : '',
            path: expected,
            hasArt: r.hasArt === true,
        });
    }
    return { schema: SKILL_ART_TABLE_SCHEMA, dir: SKILL_ART_RESOURCE_DIR, skills };
}

/** 依代號查總表列；找不到回傳 null。 */
export function findSkillArtEntry(table: SkillArtTable | null, skillId: string): SkillArtEntry | null {
    if (!table) return null;
    return table.skills.find(s => s.skillId === skillId) ?? null;
}

/** 練習結算後是否要彈插圖卡：只有練習成功存檔（ok）才彈；升級只影響卡面副標，不影響是否彈。 */
export function shouldShowSkillArtPopup(out: { ok: boolean }): boolean {
    return out.ok === true;
}

export interface SkillArtPopupInput {
    skillId: string;
    /** 技能顯示名（已翻譯） */
    name: string;
    /** 技能類別（catalog 的 category），決定佔位色塊 */
    category: string;
    /** 台詞（已由 life-skill-lines 取得）；空字串則卡面不顯示台詞列 */
    line: string;
    /** 本次是否升級；升級時副標顯示「升級」文案鍵 */
    leveledUp: boolean;
    table: SkillArtTable | null;
}

export interface SkillArtPopupView {
    skillId: string;
    name: string;
    line: string;
    /** 副標文案鍵（i18n）；未升級為 null */
    subtitleKey: string | null;
    /** 插圖 resources 路徑；無圖為 null，卡面顯示佔位 */
    artPath: string | null;
    /** 佔位色塊與首字（缺圖時使用） */
    badge: SkillArtBadge;
}

/** 組出卡面資料；缺圖、代號不合法都不拋錯，改走佔位。 */
export function buildSkillArtPopup(input: SkillArtPopupInput): SkillArtPopupView {
    const entry = findSkillArtEntry(input.table, input.skillId);
    const path = entry && entry.hasArt ? entry.path : null;
    return {
        skillId: input.skillId,
        name: input.name,
        line: input.line ?? '',
        subtitleKey: input.leveledUp ? 'life.practice.result.levelUp' : null,
        artPath: path,
        badge: skillArtBadge({ name: input.name, skillId: input.skillId, category: input.category }),
    };
}
