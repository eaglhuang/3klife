// @spec-source → Q版生活技能與生活白因子同好相性規格書 QLIFE-03 §6（doc_spec_1499）；PROG-2-10319
/**
 * LifeSkillPresenter.ts — 人物頁「生活技能」列與儀式「同道中人」提示的顯示資料（純邏輯，不依賴 cc）
 *
 * 職責：把技能經驗換成顯示列（名稱 key、等級、經驗條比例、愛好、可傳承白因子），組出同道中人詳情列。
 * 不負責：節點繪製與 i18n 字串取得（呼叫端用 key 查表；文字不得含「AI」「系統」）。
 */
import { BREWLESS_SKILL_NAME, isBrewBarred } from '../../core/systems/AdultGate';
import { DEFAULT_LIFE_SKILLS, DEFAULT_LINEAGE_COMPAT, expOfLevel, levelOfExp, lifeHobbyCompat } from '../../core/life/LifeSkills';
import type { LifeSkillsConfig, LineageCompatConfig } from '../../core/life/LifeSkills';
import { resolveLifeSkillHighPerks, HIGH_PERK_BATTLE_NOTE } from '../../core/life/LifeSkillHighPerks';

export interface LifeSkillRow {
    skillId: string;
    nameKey: string;
    /** 有值就直接顯示它，不查 nameKey（未成年的烹飪叫做菜） */
    nameText?: string;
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

// ───────────────────────── 人物頁生活技能卡版位（PROG-2-10343） ─────────────────────────

export interface SkillCellPlace {
    /** 格子左緣 x（卡片中心為原點）。 */
    x: number;
    /** 文字列中心 y（原點在卡片中心、y 向上）。 */
    labelY: number;
    /** 經驗條中心 y。 */
    barY: number;
    /** 格子寬（文字與經驗條共用）。 */
    w: number;
}

export interface SkillCardPlace {
    height: number;
    titleY: number;
    titleX: number;
    cells: SkillCellPlace[];
}

/** 卡片的排布常數：全部是寬度或列數的比例，不寫死像素位置，卡片寬度變了版位跟著變。 */
export const SKILL_CARD = { cols: 2, padXRatio: 0.04, gapRatio: 0.04, padY: 12, titleH: 24, rowH: 38, barH: 5, labelOffset: 7, barOffset: 10, visibleRows: 4 };

/** 同時畫出的格數上限（節點池大小）；技能再多也只重用這幾格，多的用捲動看。 */
export const SKILL_POOL = SKILL_CARD.cols * SKILL_CARD.visibleRows;

export interface SkillWindow { start: number; end: number; scrollRow: number; maxScrollRow: number }

/** 清單視窗：total 項、目前捲到第 scrollRow 列（每列 cols 項）；回傳顯示區間與夾好的列號。資料項目數不受限。 */
export function skillWindow(total: number, scrollRow: number): SkillWindow {
    const rows = Math.ceil(Math.max(0, total) / SKILL_CARD.cols);
    const maxScrollRow = Math.max(0, rows - SKILL_CARD.visibleRows);
    const row = Math.max(0, Math.min(maxScrollRow, Math.floor(scrollRow)));
    const start = row * SKILL_CARD.cols;
    return { start, end: Math.min(total, start + SKILL_POOL), scrollRow: row, maxScrollRow };
}

/** 依卡片寬度與要顯示的列數算每格位置；沒有列時高度為 0（整卡隱藏）。 */
export function layoutSkillCard(width: number, count: number): SkillCardPlace {
    const n = Math.max(0, Math.min(count, SKILL_POOL));
    if (n === 0) return { height: 0, titleY: 0, titleX: 0, cells: [] };
    const rows = Math.ceil(n / SKILL_CARD.cols);
    const height = SKILL_CARD.padY * 2 + SKILL_CARD.titleH + rows * SKILL_CARD.rowH;
    const padX = width * SKILL_CARD.padXRatio;
    const gap = width * SKILL_CARD.gapRatio;
    const w = (width - padX * 2 - gap * (SKILL_CARD.cols - 1)) / SKILL_CARD.cols;
    const top = height / 2;
    const cells: SkillCellPlace[] = [];
    for (let i = 0; i < n; i++) {
        const col = i % SKILL_CARD.cols;
        const row = Math.floor(i / SKILL_CARD.cols);
        const rowTop = top - SKILL_CARD.padY - SKILL_CARD.titleH - row * SKILL_CARD.rowH;
        cells.push({
            x: -width / 2 + padX + col * (w + gap), w,
            labelY: rowTop - SKILL_CARD.labelOffset - 8,
            barY: rowTop - SKILL_CARD.rowH + SKILL_CARD.barOffset,
        });
    }
    return { height, titleY: top - SKILL_CARD.padY - SKILL_CARD.titleH / 2, titleX: -width / 2 + padX, cells };
}

/** 街道（作息引擎）用底線 id，武將表用連字號 id：zhang_fei → zhang-fei。 */
export function lifeIdOfCast(castId: string): string { return castId.replace(/_/g, '-'); }

// ───────────────────────── 高等級好處列（PROG-2-11148，練習結算頁用） ─────────────────────────

export type HighPerkRowKind = 'locked' | 'personality' | 'personalityExtra' | 'domestic' | 'battle' | 'inherit';

/** 一列好處：文字 key 與參數；argKeys 是要先翻譯再填入的 key（排在 args 之前，即 {0}…）。戰場列不帶任何數值。 */
export interface HighPerkRow {
    kind: HighPerkRowKind;
    key: string;
    args: string[];
    argKeys: string[];
}

/**
 * 練習結算頁的高等級好處列：未達門檻只給一列「幾級起解鎖」；達門檻依序為個性怪癖、（滿級）額外怪癖、
 * 內政生產、戰場小加成（只標「準備中」，不顯示也不套用數值）、可傳承白因子。技能不存在回空陣列。
 */
export function buildHighPerkRows(skillId: string, level: number, cfg: LifeSkillsConfig = DEFAULT_LIFE_SKILLS): HighPerkRow[] {
    // 星數無來源時以 1★ 只用來數「有幾項內政加成」，不顯示數值
    const p = resolveLifeSkillHighPerks(skillId, level, 1, { cfg });
    if (!p) return [];
    if (!p.unlocked) {
        return [{ kind: 'locked', key: 'life.perk.row.locked', args: [String(cfg.whiteFactorMinLv)], argKeys: [] }];
    }
    const rows: HighPerkRow[] = [];
    if (p.personality.guaranteedQuirkSlots > 0) {
        rows.push({ kind: 'personality', key: 'life.perk.row.personality', args: [String(p.personality.guaranteedQuirkSlots), String(p.personality.quirkPool.length)], argKeys: [] });
    }
    if (p.personality.extraQuirkChance > 0) {
        rows.push({ kind: 'personalityExtra', key: 'life.perk.row.personalityExtra', args: [String(Math.round(p.personality.extraQuirkChance * 100))], argKeys: [] });
    }
    const domesticCount = Object.keys(p.domestic.values).length;
    if (domesticCount > 0) {
        rows.push({ kind: 'domestic', key: 'life.perk.row.domestic', args: [String(domesticCount)], argKeys: [] });
    }
    if (Object.keys(p.battle.values).length > 0) {
        rows.push({ kind: 'battle', key: 'life.perk.row.battle', args: [], argKeys: [HIGH_PERK_BATTLE_NOTE] });
    }
    if (p.inheritable.eligible && p.inheritable.factorNameKey) {
        const max = p.inheritable.rateMul > 1;
        rows.push({
            kind: 'inherit', key: max ? 'life.perk.row.inheritMax' : 'life.perk.row.inherit',
            args: max ? [String(p.inheritable.rateMul)] : [], argKeys: [p.inheritable.factorNameKey],
        });
    }
    return rows;
}

/** 未成年的烹飪列改叫「做菜」 */
export function brewlessRows(generalId: string, rows: LifeSkillRow[]): LifeSkillRow[] {
    return rows.map((row) => (isBrewBarred(generalId, row.skillId) ? { ...row, nameText: BREWLESS_SKILL_NAME } : row));
}
