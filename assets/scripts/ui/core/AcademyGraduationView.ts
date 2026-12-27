// @spec-source → MVP核心循環貫通與遊玩動線功能規格書.md (doc_spec_0308) Phase 2 畢業審定、CP-07；PROG-2-1956
/**
 * AcademyGraduationView — 學府結業結算的畫面文字（純邏輯，不依賴 cc）
 *
 * 把 AcademyGraduationResult 轉成結算彈窗要顯示的字：評級、五維總和、新學戰法、新解鎖特質。
 * 戰法／特質名稱由宿主注入，查不到時退回 id；文案缺 key 時退回 zh-TW 預設。
 */
import { tacticLabelOrUnnamed } from '../../core/systems/TacticFallbackName';
import type { AcademyGraduationResult } from '../../core/systems/nurture/AcademyGraduation';
import type { GraduationCeremonyModel } from '../../core/systems/nurture/AcademyCeremonyViewModel';
import type { SeasonEndViewModel } from '../../core/systems/nurture/AcademySeasonEndViewModel';
import { formatCareerMarkBadge } from './AcademyInheritView';
import type { SnapshotSeasonBuyRow } from '../../core/systems/nurture/AcademySkillBuyEntry';
import { hintDiscountPct } from '../../core/systems/nurture/AcademySkillPointLedger';
import type { AcademyGradShopItem } from '../coreux/AcademyGradLayout';
import { computeTitleCollectionBonus, houseLearningUnlocks, readGraduateHistory } from '../../core/systems/nurture/AcademyHouseLearning';

export const ACADEMY_GRADUATION_FALLBACK_ZH_TW: Readonly<Record<string, string>> = {
    'ui.academy.opportunity.tactic_unknown': '一門戰法',
    'ui.academy.graduation.title': '學府結業',
    'ui.academy.graduation.grade': '評級 {0}',
    'ui.academy.graduation.stat_total': '五維總和 {0}',
    'ui.academy.graduation.tactics': '新學戰法：{0}',
    'ui.academy.graduation.tactics_none': '新學戰法：無',
    'ui.academy.graduation.traits': '新解鎖特質：{0}',
    'ui.academy.graduation.traits_none': '新解鎖特質：無',
    'ui.academy.graduation.career_mark': '生平印記：{0}',
    'ui.academy.graduation.career_mark_none': '生平印記：本輪尚無凝練印記',
    'ui.academy.graduation.failed': '結業失敗，請確認學府修業已完成',
    'ui.academy.graduation.shop_balance': '剩餘學識點 {0}',
    'ui.academy.graduation.shop_row': '{0}　學費 {1}',
    'ui.academy.graduation.shop_row_blocked': '{0}　學費 {1}（點數不足）',
    'ui.academy.graduation.shop_empty': '目前沒有可買的戰法',
    'ui.academy.graduation.shop_buy_failed': '學識點不足',
    'ui.academy.graduation.shop_grant_failed': '戰法沒有學成，學識點沒有扣',
    'ui.academy.graduation.house': '家學 Lv.{0}（本次 +{1} 點，累計 {2} 點）',
    'ui.academy.graduation.house_up': '家學升到 Lv.{0}！解鎖：{1}',
    'ui.academy.graduation.honor': '榮譽稱號：{0}',
    'ui.academy.house.unlock.history.view': '歷屆紀錄',
    'ui.academy.house.unlock.mentor.carry': '師恩傳承',
    'ui.academy.house.unlock.factor.reenroll': '因子再入學',
    'ui.academy.house.unlock.course.bias': '課程偏向',
    'ui.academy.house.unlock.green.pool.extra': '綠因子擴池',
    'ui.academy.house.unlock.honor.title': '榮譽稱號',
    'ui.academy.honor.htitle.yingchuan.full': '潁川全才',
    'ui.academy.honor.htitle.youzhou.full': '幽州全才',
    'ui.academy.honor.htitle.full': '全才學子',
    'ui.academy.settle.prayer': '年末祈禱已生效（第 {0} 年）',
    'ui.academy.settle.prayer_done': '第 {0} 年的祈禱本次不重複計入',
    'ui.academy.settle.rating': '結業評級 {1}（{0} 分）',
    'ui.academy.settle.mentor': '師恩 Lv.{0}，加成 +{1}%',
    'ui.academy.settle.factors': '本次寫入 {0} 項因子，留給下一代',
};

export type AcademyGraduationTextLookup = (key: string) => string;
export type AcademyGraduationNameLookup = (id: string) => string | undefined;

const IDENTITY_LOOKUP: AcademyGraduationTextLookup = (key) => key;

function textOf(lookup: AcademyGraduationTextLookup, key: string, ...args: (string | number)[]): string {
    const localized = lookup(key);
    const template = localized === key ? (ACADEMY_GRADUATION_FALLBACK_ZH_TW[key] ?? key) : localized;
    return template.replace(/\{(\d+)\}/g, (match, index: string) => {
        const value = args[Number(index)];
        return value === undefined ? match : String(value);
    });
}

export interface AcademyGraduationViewDeps {
    lookup?: AcademyGraduationTextLookup;
    tacticName?: AcademyGraduationNameLookup;
    traitName?: AcademyGraduationNameLookup;
    /** 武將顯示名；查無時只顯示標題 */
    generalName?: string;
}

/** 結算彈窗的欄位文字，key 對應 academy-graduation-main.json 的 id */
export interface AcademyGraduationViewTexts {
    academyGradTitle: string;
    academyGradGrade: string;
    academyGradStatTotal: string;
    academyGradTactics: string;
    academyGradTraits: string;
    academyGradCareerMark: string;
}

/** 戰法庫 id（tactic-xxx）查不到名稱時不外露，改顯示「一門戰法」；其餘 id 照舊退回原字 */
function idFallback(id: string, lookup: AcademyGraduationTextLookup): string {
    return id.startsWith('tactic-') ? textOf(lookup, 'ui.academy.opportunity.tactic_unknown') : tacticLabelOrUnnamed(id);
}

function namesText(ids: readonly string[], nameOf: AcademyGraduationNameLookup | undefined, lookup: AcademyGraduationTextLookup = IDENTITY_LOOKUP): string {
    return ids.map((id) => nameOf?.(id) ?? idFallback(id, lookup)).join('、');
}

export function academyGraduationTexts(result: Readonly<AcademyGraduationResult>, deps: AcademyGraduationViewDeps = {}): AcademyGraduationViewTexts {
    const lookup = deps.lookup ?? IDENTITY_LOOKUP;
    const title = textOf(lookup, 'ui.academy.graduation.title');
    return {
        academyGradTitle: deps.generalName ? `${title}　${deps.generalName}` : title,
        academyGradGrade: textOf(lookup, 'ui.academy.graduation.grade', result.grade),
        academyGradStatTotal: textOf(lookup, 'ui.academy.graduation.stat_total', result.statTotal),
        academyGradTactics: result.newTactics.length > 0
            ? textOf(lookup, 'ui.academy.graduation.tactics', namesText(result.newTactics, deps.tacticName, lookup))
            : textOf(lookup, 'ui.academy.graduation.tactics_none'),
        academyGradTraits: result.traits.length > 0
            ? textOf(lookup, 'ui.academy.graduation.traits', namesText(result.traits, deps.traitName))
            : textOf(lookup, 'ui.academy.graduation.traits_none'),
        academyGradCareerMark: [
            result.careerMark
                ? textOf(lookup, 'ui.academy.graduation.career_mark', formatCareerMarkBadge(result.careerMark, lookup))
                : textOf(lookup, 'ui.academy.graduation.career_mark_none'),
            ...houseLearningLines(result, lookup),
        ].join('\n'),
    };
}

/** 家學層級與榮譽稱號的結算行（功能關閉、重入結算沒有累積時為空；榮譽稱號只看這所學府集滿四評級）。 */
export function houseLearningLines(result: Readonly<AcademyGraduationResult>, lookup: AcademyGraduationTextLookup = IDENTITY_LOOKUP): string[] {
    const house = result.houseLearning;
    if (!house) return [];
    const lines = [textOf(lookup, 'ui.academy.graduation.house', house.levelAfter, house.gain, house.points)];
    if (house.levelAfter > house.levelBefore) {
        const fresh = houseLearningUnlocks(house.levelAfter).filter((key) => !houseLearningUnlocks(house.levelBefore).includes(key));
        const names = fresh.map((key) => textOf(lookup, `ui.academy.house.unlock.${key}`));
        if (names.length > 0) lines.push(textOf(lookup, 'ui.academy.graduation.house_up', house.levelAfter, names.join('、')));
    }
    const history = readGraduateHistory(result.general.academyGraduateHistory);
    const academyId = history.length > 0 ? history[history.length - 1].academyId : '';
    const honorId = academyId ? computeTitleCollectionBonus(history, academyId).honorTitleId : null;
    if (honorId) lines.push(textOf(lookup, 'ui.academy.graduation.honor', textOf(lookup, `ui.academy.honor.${honorId}`)));
    return lines;
}

/** 結業失敗時顯示的提示文字 */
export function academyGraduationFailedText(lookup: AcademyGraduationTextLookup = IDENTITY_LOOKUP): string {
    return textOf(lookup, 'ui.academy.graduation.failed');
}

/** 買戰法區最多同時列出幾列（畫面上的購買鈕數量） */
/** 等併入主表的新鍵（i18n-requests/academy-shop-no-cap-1226f.json）。舊鍵 shop_buy_failed 的主表字仍寫著已取消的上限，不再使用。 */
export const ACADEMY_GRADUATION_PENDING_ZH_TW: Readonly<Record<string, string>> = {
    'ui.academy.graduation.shop_buy_failed_points': '學識點不足，沒有買成',
};

export const ACADEMY_GRADUATION_SHOP_ROWS = 4;

export interface AcademyGraduationShopView {
    texts: Record<string, string>;
    actives: Record<string, boolean>;
}

/**
 * 買戰法區的文字與按鈕顯示：餘額一行，戰法最多 ACADEMY_GRADUATION_SHOP_ROWS 列（id academyGradShopRow{i}／btnAcademyGradBuy{i}）。
 * 奧義與已學會的列由呼叫端先擋掉，這裡只顯示 view-model 的 rows。
 */
export function academyGraduationShopView(
    model: Readonly<SeasonEndViewModel>,
    deps: Pick<AcademyGraduationViewDeps, 'lookup' | 'tacticName'> = {},
): AcademyGraduationShopView {
    const lookup = deps.lookup ?? IDENTITY_LOOKUP;
    const texts: Record<string, string> = {
        academyGradShopBalance: textOf(lookup, 'ui.academy.graduation.shop_balance', model.balance),
    };
    const actives: Record<string, boolean> = { academyGradShopBox: true };
    for (let i = 0; i < ACADEMY_GRADUATION_SHOP_ROWS; i++) {
        const row = model.rows[i];
        actives[`btnAcademyGradBuy${i}`] = !!row;
        texts[`academyGradShopRow${i}`] = row
            ? textOf(lookup, row.affordable ? 'ui.academy.graduation.shop_row' : 'ui.academy.graduation.shop_row_blocked', deps.tacticName?.(row.id) ?? idFallback(row.id, lookup), row.price)
            : (i === 0 ? textOf(lookup, 'ui.academy.graduation.shop_empty') : '');
    }
    return { texts, actives };
}

/** 典禮逐步文字：依 buildGraduationCeremonyModel 的區塊順序，每段一行（祈禱、評級、師恩、因子） */
export function academyCeremonyText(model: Readonly<GraduationCeremonyModel>, lookup: AcademyGraduationTextLookup = IDENTITY_LOOKUP): string {
    return model.sections.map((s) => textOf(lookup, s.noteKey, ...s.noteArgs)).join('\n');
}

export function academyShopBuyFailedText(lookup: AcademyGraduationTextLookup = IDENTITY_LOOKUP): string {
    const key = 'ui.academy.graduation.shop_buy_failed_points';
    const text = lookup(key);
    return text && text !== key ? text : ACADEMY_GRADUATION_PENDING_ZH_TW[key];
}

export function academyShopGrantFailedText(lookup: AcademyGraduationTextLookup = IDENTITY_LOOKUP): string {
    return textOf(lookup, 'ui.academy.graduation.shop_grant_failed');
}

/** 期末加點全清單（手機版子頁）：每列戰法名、學費、折扣提示、已買標記；idx 對應 buy:N。沒有提示與折扣的列備註為空。 */
export function academyGraduationShopItems(
    rows: readonly SnapshotSeasonBuyRow[],
    deps: Pick<AcademyGraduationViewDeps, 'lookup' | 'tacticName'> = {},
): AcademyGradShopItem[] {
    const lookup = deps.lookup ?? IDENTITY_LOOKUP;
    const fixed = (key: string, fallback: string, ...args: (string | number)[]): string => {
        const localized = lookup(key);
        const template = localized && localized !== key ? localized : fallback;
        return template.replace(/\{(\d+)\}/g, (match, index: string) => (args[Number(index)] === undefined ? match : String(args[Number(index)])));
    };
    return rows.map((row, idx) => {
        const bought = row.blockedReason === 'learned';
        const affordable = row.affordable;
        const parts: string[] = [];
        if (!bought && row.hintLevel > 0) parts.push(fixed('ui.academy.shop.hint_tag', '提示 Lv{0}（-{1}%）', row.hintLevel, hintDiscountPct(row.hintLevel)));
        if (!bought && row.seasonDiscountPct > 0) parts.push(fixed('ui.academy.shop.discount_tag', '折扣 {0}%', row.seasonDiscountPct));
        const name = deps.tacticName?.(row.id) ?? idFallback(row.id, lookup);
        const price = bought
            ? fixed('ui.academy.shop.reason.learned', '已經學會了')
            : textOf(lookup, affordable ? 'ui.academy.graduation.shop_row' : 'ui.academy.graduation.shop_row_blocked', name, row.price).replace(`${name}　`, '');
        return { idx, name, price, note: parts.join('　'), bought, affordable };
    });
}
