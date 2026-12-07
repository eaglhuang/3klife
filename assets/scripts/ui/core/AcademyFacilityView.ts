// @spec-source → 學府培育機制拆解_賽馬娘對照.md §3 期末技能加點、§4 P2「學堂等級」（提案數字，PM 暫定 12/07）；PROG-2-11045
/**
 * AcademyFacilityView — 學堂加成與期末加點畫面的文字與顯示狀態（純邏輯，不依賴 cc）。
 *
 * 輸入是控制器整理好的 FacilityViewModel（學堂等級＋期末加點 view-model），輸出是 AcademyFlowViewState
 * （texts / actives / enabled），key 對應 academy-facility-main.json 的節點 id，由 applyFlowView 套到節點上。
 *
 * 文案 key 一律為 academy.view.*；語系表缺該 key 時退回本檔的 zh-TW 預設（與 AcademyFlowView 同一做法）。
 * 本畫面只顯示資料，不開放購買：期末加點列沒有購買按鈕。
 */
import { facilityBonusForTraining, facilityBonusPct } from '../../core/systems/nurture/AcademyFacilityBonus';
import { FACILITY_MAX_LEVEL } from '../../core/systems/nurture/AcademyFacilityLevel';
import type { SeasonEndBlockedReason, SeasonEndRow, SeasonEndViewModel } from '../../core/systems/nurture/AcademySeasonEndViewModel';
import type { AcademySkillTier } from '../../core/systems/nurture/AcademySkillPointLedger';
import type { AcademyFlowTextLookup, AcademyFlowViewState } from './AcademyFlowView';

/** 期末加點列最多顯示幾列（版面高度有限；超出的列以「另有 N 項」提示）。 */
export const FACILITY_SEASON_ROWS = 6;

/** 基準訓練點數，用來示範加成後的實得點數（只用於文案，不影響計算）。 */
export const FACILITY_EXAMPLE_BASE_GAIN = 10;

export const ACADEMY_VIEW_FALLBACK_ZH_TW: Readonly<Record<string, string>> = {
    'academy.view.facility.title': '學堂加成與期末加點',
    'academy.view.facility.back': '返回',
    'academy.view.facility.open': '學堂與加點',
    'academy.view.facility.section': '學堂加成',
    'academy.view.facility.level': '學堂等級 {0} / {1}',
    'academy.view.facility.bonus_now': '目前加成：訓練收益 +{0}%',
    'academy.view.facility.bonus_rule': '每升一級 +{0}%，滿級 {1} 級可達 +{2}%',
    'academy.view.facility.example': '例：基礎訓練 {0} 點，加成後實得 {1} 點',
    'academy.view.facility.level_zero': '學堂尚未升級，升級後才會有加成',
    'academy.view.facility.level_max': '學堂已達滿級',
    'academy.view.season.section': '期末加點',
    'academy.view.season.balance': '學識點 {0}',
    'academy.view.season.remaining': '本季剩餘可花 {0} / {1}',
    'academy.view.season.row': '{0}（{1}）　學費 {2} 點　{3}',
    'academy.view.season.more': '另有 {0} 項未顯示',
    'academy.view.season.empty': '本季沒有可加點的戰法',
    'academy.view.season.note': '本畫面僅顯示資料，尚未開放購買',
    'academy.view.season.tier.small': '小型',
    'academy.view.season.tier.medium': '中型',
    'academy.view.season.tier.large': '大型',
    'academy.view.season.status.none': '可加點',
    'academy.view.season.status.insufficient': '點數不足',
    'academy.view.season.status.season-cap': '超過本季上限',
    'academy.view.season.status.secret': '奧義不可用學識點購買',
    'academy.view.season.status.learned': '已學會',
    'academy.view.season.status.invalid': '計價異常',
};

/** 期末加點區的整體輸入。tacticName 查無時顯示戰法 id。 */
export interface FacilityViewModel {
    /** 目前學堂等級；超出 0 ～ FACILITY_MAX_LEVEL 或非整數時夾回合法範圍（顯示用，不丟錯）。 */
    readonly facilityLevel: number;
    /** 期末加點 view-model；尚未取得資料時為 null，顯示空列表。 */
    readonly season: SeasonEndViewModel | null;
    readonly tacticName?: (id: string) => string | undefined;
    /** 底部提示（選填）。 */
    readonly notice?: string;
}

export function clampFacilityLevel(level: number): number {
    if (!Number.isFinite(level)) return 0;
    return Math.min(FACILITY_MAX_LEVEL, Math.max(0, Math.round(level)));
}

/** 查語系並代入 {0}{1}…；lookup 回傳 key 本身視為查無，退回本檔 zh-TW 預設。 */
export function facilityViewText(lookup: AcademyFlowTextLookup, key: string, ...args: (string | number)[]): string {
    const localized = lookup(key);
    const template = localized === key ? (ACADEMY_VIEW_FALLBACK_ZH_TW[key] ?? key) : localized;
    return template.replace(/\{(\d+)\}/g, (match, index: string) => {
        const value = args[Number(index)];
        return value === undefined ? match : String(value);
    });
}

function tierText(lookup: AcademyFlowTextLookup, tier: AcademySkillTier): string {
    return facilityViewText(lookup, `academy.view.season.tier.${tier}`);
}

function statusText(lookup: AcademyFlowTextLookup, reason: SeasonEndBlockedReason): string {
    return facilityViewText(lookup, `academy.view.season.status.${reason}`);
}

function rowText(lookup: AcademyFlowTextLookup, row: SeasonEndRow, name: string): string {
    return facilityViewText(lookup, 'academy.view.season.row', name, tierText(lookup, row.tier), row.price, statusText(lookup, row.blockedReason));
}

/** 組出學堂加成與期末加點畫面的文字、顯示與可按狀態（節點 id 見 academy-facility-main.json）。 */
export function academyFacilityView(vm: Readonly<FacilityViewModel>, lookup: AcademyFlowTextLookup = (key) => key): AcademyFlowViewState {
    const t = (key: string, ...args: (string | number)[]): string => facilityViewText(lookup, key, ...args);
    const level = clampFacilityLevel(vm.facilityLevel);
    const pctNow = facilityBonusPct(level);
    const pctMax = facilityBonusPct(FACILITY_MAX_LEVEL);
    const perLevel = facilityBonusPct(1);

    const texts: Record<string, string> = {
        acFacTitle: t('academy.view.facility.title'),
        acFacBackLabel: t('academy.view.facility.back'),
        acFacSectionTitle: t('academy.view.facility.section'),
        acFacLevel: t('academy.view.facility.level', level, FACILITY_MAX_LEVEL),
        acFacBonusNow: t('academy.view.facility.bonus_now', pctNow),
        acFacBonusRule: t('academy.view.facility.bonus_rule', perLevel, FACILITY_MAX_LEVEL, pctMax),
        acFacExample: t('academy.view.facility.example', FACILITY_EXAMPLE_BASE_GAIN, facilityBonusForTraining(level, FACILITY_EXAMPLE_BASE_GAIN)),
        acFacLevelHint: level === 0
            ? t('academy.view.facility.level_zero')
            : level >= FACILITY_MAX_LEVEL ? t('academy.view.facility.level_max') : '',
        acFacSeasonTitle: t('academy.view.season.section'),
        acFacSeasonNote: t('academy.view.season.note'),
        acFacNotice: vm.notice ?? '',
    };

    const season = vm.season;
    texts.acFacBalance = season ? t('academy.view.season.balance', season.balance) : '';
    texts.acFacRemaining = season ? t('academy.view.season.remaining', season.seasonRemaining, season.seasonCap) : '';

    const rows = season?.rows ?? [];
    const shown = rows.slice(0, FACILITY_SEASON_ROWS);
    for (let i = 0; i < FACILITY_SEASON_ROWS; i++) {
        const row = shown[i];
        texts[`acFacRow${i}`] = row ? rowText(lookup, row, vm.tacticName?.(row.id) ?? row.id) : '';
    }
    const hidden = rows.length - shown.length;
    texts.acFacMore = hidden > 0 ? t('academy.view.season.more', hidden) : '';
    texts.acFacSeasonEmpty = t('academy.view.season.empty');

    const actives: Record<string, boolean> = {
        acFacBonusBox: true,
        acFacSeasonBox: true,
        acFacSeasonEmpty: rows.length === 0,
        acFacMore: hidden > 0,
    };
    for (let i = 0; i < FACILITY_SEASON_ROWS; i++) {
        actives[`acFacRow${i}`] = shown[i] !== undefined;
    }

    // 本畫面沒有購買動作：唯一的可按鈕是返回。
    const enabled: Record<string, boolean> = { btnAcFacBack: true };
    return { texts, actives, enabled };
}
