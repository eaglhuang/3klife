// @spec-source → 武將人物介面規格書.md (doc_ui_0012)；PROG-2-1429 依建檔紀錄補標出處
/**
 * GeneralDetailFormatters
 *
 * 將 legacy GeneralDetail runtime 的私有格式化工具提取為共用函式，
 * 供各 ChildPanel 類別直接導入使用。
 *
 * 玩家看得到的文字一律走 services().i18n.tr(鍵, 繁中原文)；
 * 查不到語系或服務尚未就緒時回傳下方對照表的繁中原文（與改前相同）。
 */
import { factorLabelOf } from '../../../core/systems/FactorDisplayName';
import type { GeneralConfig, GeneralGeneConfig } from '../../../core/models/GeneralUnit';
import { factorMaskView } from '../../../core/systems/FactorMask';
import { LAYERED_STAT_KEYS, percentStatOf, type LayeredStatKey } from '../../../core/systems/StatLayers';
import { services } from '../../../core/managers/ServiceLoader';
import { zhOnly } from '../../../shared/ZhTr';

/** 取翻譯；服務未就緒或缺鍵時用繁中原文（插入 {0}{1} 參數）。 */
export function fmtTr(key: string, zhTW: string, ...args: string[]): string {
    try {
        return services().i18n.tr(key, zhTW, ...args);
    } catch {
        return zhOnly(key, zhTW, ...args);
    }
}

// ─── 顯示對照表 ───────────────────────────────────────────────────────────────

export const FACTION_DISPLAY: Record<string, string> = {
    player: '玩家',
    enemy: '敵方',
};

export const ROLE_DISPLAY: Record<string, string> = {
    Combat: '戰鬥武將',
    Support: '支援武將',
    Hybrid: '複合武將',
};

export const STATUS_DISPLAY: Record<string, string> = {
    'Active': '壯年',
    'Young': '未成年',
    'Retired': '隱居',
    'Injured': '重傷',
    'Mystery': '幼年未開蒙',
    'Unveiled': '已開蒙',
};

export const TERRAIN_DISPLAY: Record<string, string> = {
    plain: '平原',
    river: '河流',
    mountain: '山地',
    fortress: '城池',
    desert: '沙漠',
    forest: '林地',
    water: '水域',
};

export const SKILL_DISPLAY_NAME: Record<string, string> = {
    'zhang-fei-roar': '震吼（全體暈眩 1 回合）',
    'guan-yu-slash': '月牙刀斬（自動選最佳直線）',
    'lu-bu-rampage': '天下無雙（自動選最佳扇形）',
    'cao-cao-tactics': '兵不厭詐（自動鎖定前線）',
    'zhao-yun-pierce': '龍膽·破軍（自動貫穿最佳列）',
    'zhuge-liang-storm': '諸葛風暴（自動選最大範圍）',
    'zhou-yu-inferno': '周瑜炎陣（自動點燃敵軍所在格）',
    'sun-quan-tide': '江潮列陣（自動掃蕩中心周邊）',
    'liu-bei-rally': '仁德號召（固定全軍支援）',
    'diao-chan-charm': '閉月傾城（固定全敵控制）',
    'cao-zhi-verse': '七步成章（自動選最佳扇形）',
    'guo-jia-foresight': '鬼謀先機（自動選最佳範圍）',
    'sima-yi-shadow': '司馬影策（固定全敵壓制）',
};

export const TACTIC_CATEGORY_DISPLAY: Record<string, string> = {
    charge: '突擊',
    formation: '陣型',
    ranged: '遠程',
    scheme: '計略',
    support: '支援',
    ambush: '伏擊',
    control: '控制',
    duel: '單挑',
    passive: '被動',
};

export const SKILL_SLOT_SOURCE_DISPLAY: Record<string, string> = {
    inborn: '天賦',
    bloodline: '血統',
    awakened: '覺醒',
    locked: '鎖定',
    template: '專屬',
    talisman: '虎符',
    education: '培育',
    event: '事件',
};

/** 對照表查值：有收錄的代號走鍵；沒收錄的原樣回傳（內部代號不翻）。 */
function labelOf(keyPrefix: string, table: Record<string, string>, id: string): string {
    return Object.prototype.hasOwnProperty.call(table, id) ? fmtTr(`${keyPrefix}${id}`, table[id]) : id;
}

/** 技能顯示名（依技能代號）；沒收錄回 undefined，由呼叫端決定後備。 */
export function skillDisplayNameOf(skillId: string): string | undefined {
    if (!Object.prototype.hasOwnProperty.call(SKILL_DISPLAY_NAME, skillId)) return undefined;
    return fmtTr(`ui.general.fmt.skill.${skillId}`, SKILL_DISPLAY_NAME[skillId]);
}

/** 地形顯示名（依地形代號）；沒收錄回 undefined。 */
export function terrainDisplayNameOf(terrainId: string): string | undefined {
    if (!Object.prototype.hasOwnProperty.call(TERRAIN_DISPLAY, terrainId)) return undefined;
    return fmtTr(`ui.general.fmt.terrain.${terrainId}`, TERRAIN_DISPLAY[terrainId]);
}

// ─── Formatter 函式 ───────────────────────────────────────────────────────────

const UNREVEALED_ZH = '🔒 未公開';

export function mask(value: string | number | undefined, fallback = fmtTr('ui.general.fmt.unrevealed', UNREVEALED_ZH)): string {
    return value !== undefined && value !== '' ? `${value}` : fallback;
}

export function formatFaction(faction: string | undefined): string {
    if (!faction) return fmtTr('ui.general.fmt.unrevealed', UNREVEALED_ZH);
    return labelOf('ui.general.fmt.faction.', FACTION_DISPLAY, faction);
}

export function formatRole(role: string | undefined): string {
    if (!role) return fmtTr('ui.general.fmt.unclassified', '🔒 未分流');
    return labelOf('ui.general.fmt.role.', ROLE_DISPLAY, role);
}

export function formatStatus(status: string | undefined): string {
    if (!status) return fmtTr('ui.general.fmt.unrevealed', UNREVEALED_ZH);
    return labelOf('ui.general.fmt.status.', STATUS_DISPLAY, status);
}

export function formatStatValue(value: number | undefined): string {
    return value !== undefined ? `${value}` : fmtTr('ui.general.fmt.unrevealed', UNREVEALED_ZH);
}

export function buildRoleSummary(str?: number, int?: number, lea?: number): string {
    const values = [
        { key: 'ui.general.fmt.role_type.str', zh: '武力型', value: str ?? -1 },
        { key: 'ui.general.fmt.role_type.int', zh: '謀略型', value: int ?? -1 },
        { key: 'ui.general.fmt.role_type.lea', zh: '統率型', value: lea ?? -1 },
    ].sort((l, r) => r.value - l.value);
    return values[0].value >= 0 ? fmtTr(values[0].key, values[0].zh) : fmtTr('ui.general.fmt.role_unjudged', '🔒 尚未判定');
}

/**
 * 因子槽文字。傳入玩家發現等級時走 FactorMask：看不到的因子顯示「??? (Lv N 解鎖)」，
 * 未傳等級時維持舊行為（直接顯示名稱）。showStars：看得到的因子補上星數（總綱 M_stage 表 G2 起）。
 */
export function formatGene(slotIndex: number, gene?: GeneralGeneConfig, playerLevel?: number, showStars = false): string {
    if (!gene) return fmtTr('ui.general.fmt.gene.unknown', '因子槽 {0}：🔒 未知因子', String(slotIndex));
    if (playerLevel !== undefined) {
        const view = factorMaskView(gene, playerLevel);
        const stars = showStars && view.revealed && gene.level !== undefined ? ` ★${gene.level}` : '';
        return fmtTr('ui.general.fmt.gene.slot', '因子槽 {0}：{1}', String(slotIndex), `${view.active ? '' : '🔒 '}${view.label}${stars}`);
    }
    if (gene.isLocked) {
        const dl = gene.discoveryLevel !== undefined ? fmtTr('ui.general.fmt.gene.discovery', '（發現等級 {0}）', String(gene.discoveryLevel)) : '';
        return fmtTr('ui.general.fmt.gene.locked', '因子槽 {0}：🔒 {1}{2}', String(slotIndex), factorLabelOf(gene), dl);
    }
    const parts = [
        factorLabelOf(gene),
        gene.type ? `[${gene.type}]` : '',
        gene.level !== undefined ? `★${gene.level}` : '',
        gene.description ?? '',
    ].filter(Boolean);
    return fmtTr('ui.general.fmt.gene.slot', '因子槽 {0}：{1}', String(slotIndex), parts.join(' '));
}

export function formatList(values: string[] | undefined, fallback: string): string {
    if (!values || values.length === 0) return fallback;
    return values.map((v) => `• ${v}`).join('\n');
}

export function formatBulletList(values: string[], fallback: string): string {
    if (values.length === 0) return fallback;
    return values.map((value) => `• ${value}`).join('\n');
}

export function formatSkillSource(source: string | undefined): string {
    if (!source) return fmtTr('ui.general.fmt.source_none', '未註記');
    return labelOf('ui.general.fmt.slot_source.', SKILL_SLOT_SOURCE_DISPLAY, source);
}

export function formatTacticCategory(category: string | undefined): string {
    if (!category) return fmtTr('ui.general.fmt.tactic_default', '戰法');
    return labelOf('ui.general.fmt.tactic_category.', TACTIC_CATEGORY_DISPLAY, category);
}

export function formatAptitudeMap(
    values: Record<string, string> | undefined,
    keys: string[],
    labels: Record<string, string>
): string {
    if (!values) return fmtTr('ui.general.fmt.aptitude_unset', '🔒 尚未建立適性資料');
    return keys.map((k) => `${labels[k]}：${values[k] ?? '🔒'}`).join('\n');
}

export function resolveStat(config: GeneralConfig, key: string): number | undefined {
    // 五維回百分制戰鬥值（評級、定位等計算用）；畫面顯示的大數值另走 powerStatDisplay
    if ((LAYERED_STAT_KEYS as readonly string[]).includes(key)) return percentStatOf(config, key as LayeredStatKey);
    const nested = (config.stats as Record<string, number> | undefined)?.[key];
    if (nested !== undefined) return nested;
    return (config as unknown as Record<string, number>)[key];
}
