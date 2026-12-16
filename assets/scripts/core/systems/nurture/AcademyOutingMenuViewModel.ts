// @spec-source → 外出／療養選單畫面稿 18-外出、19-療養（academy-flow-1209）；G15 出遊療養規則 AcademyOutingRecuperate
/**
 * AcademyOutingMenuViewModel — 外出／療養選單的純資料模型（純邏輯，不依賴 cc）。
 *
 * 回答三件事：本季還能出遊幾次、四個去處各是什麼（placeKey 取自 academy-outing-events.json）、
 * 療養鈕能不能按。判定全部沿用 AcademyOutingRecuperate 與引擎匯出的 academyNegativeStatuses，
 * 不在這裡另寫一套規則。不改傳入的快照。
 */
import outingEvents from '../../../../resources/data/academy-outing-events.json';
import {
    ACADEMY_OUTING_RECUPERATE_RULES,
    normalizeOutingUsedSeasons,
    outingBlockReason,
    recuperateBlockReason,
    type OutingRecuperateState,
} from './AcademyOutingRecuperate';
import { academyNegativeStatuses } from './AcademyTrainingEngine';
import { seasonIndexOf } from './AcademyGrowthRules';
import type { AcademyStateSnapshot } from './AcademyTypes';
import { academyCourseRoster } from './AcademyCourseStation';
import { isOutingPlaceKey, outingPlaceKeyOf } from './AcademyOutingPlaces';

/** 四個去處（畫面稿：市、書、郊、與教官同行）。placeKey 必須存在於 academy-outing-events.json */
export interface AcademyOutingDestinationDef {
    readonly id: 'market' | 'teahouse' | 'hill' | 'tutor';
    readonly placeKey: string;
    readonly nameKey: string;
    readonly descKey: string;
    /** 只有「與教官同行」需要羈絆門檻 */
    readonly needsTutorBond: boolean;
}

export const ACADEMY_OUTING_DESTINATIONS: readonly AcademyOutingDestinationDef[] = [
    { id: 'market', placeKey: outingPlaceKeyOf('market'), nameKey: 'ui.academy.outingmenu.dest.market.name', descKey: 'ui.academy.outingmenu.dest.market.desc', needsTutorBond: false },
    { id: 'teahouse', placeKey: outingPlaceKeyOf('teahouse'), nameKey: 'ui.academy.outingmenu.dest.teahouse.name', descKey: 'ui.academy.outingmenu.dest.teahouse.desc', needsTutorBond: false },
    { id: 'hill', placeKey: outingPlaceKeyOf('hill'), nameKey: 'ui.academy.outingmenu.dest.hill.name', descKey: 'ui.academy.outingmenu.dest.hill.desc', needsTutorBond: false },
    { id: 'tutor', placeKey: outingPlaceKeyOf('garden'), nameKey: 'ui.academy.outingmenu.dest.tutor.name', descKey: 'ui.academy.outingmenu.dest.tutor.desc', needsTutorBond: true },
];

export interface AcademyOutingDestinationRow {
    readonly id: AcademyOutingDestinationDef['id'];
    readonly placeKey: string;
    readonly nameKey: string;
    readonly descKey: string;
    readonly enabled: boolean;
    /** 不能選的原因 key；可選為 null */
    readonly disabledReasonKey: string | null;
}

export interface AcademyOutingMenuViewModel {
    /** 1 起算的季序 */
    readonly seasonIndex: number;
    readonly seasonOutingMax: number;
    readonly seasonOutingLeft: number;
    readonly seasonLeftKey: 'ui.academy.outingmenu.seasonLeft';
    readonly outingEnabled: boolean;
    readonly outingDisabledReasonKey: string | null;
    readonly destinations: readonly AcademyOutingDestinationRow[];
    readonly recuperate: {
        readonly enabled: boolean;
        readonly disabledReasonKey: string | null;
        /** 療養會清掉的負面狀態（沿用引擎讀出的名稱） */
        readonly negativeStatuses: readonly string[];
    };
}

export interface AcademyOutingMenuOptions {
    /** 與教官的羈絆是否已達門檻；未給視為未達 */
    readonly tutorBondUnlocked?: boolean;
}

/** 庭園（與教官同行）開放條件，數值來自 academy-outing-events.json 的 tutorGarden */
export interface AcademyTutorGardenRules {
    /** 任一位教官羈絆達到此值即開放 */
    readonly bondThreshold: number;
    /** 教官羈絆尚未接線時的保底：此回合（含）之後開放 */
    readonly fallbackFromTurn: number;
}

const TUTOR_GARDEN_RULES: AcademyTutorGardenRules =
    (outingEvents as unknown as { readonly tutorGarden: AcademyTutorGardenRules }).tutorGarden;

/**
 * 庭園（與教官同行）是否開放，全專案共用的單一判定。
 * - tutorBonds：各教官的羈絆值（尚未接線時傳空陣列）；任一 >= bondThreshold 即開放。
 * - 保底：currentTurn >= fallbackFromTurn 即開放。羈絆接上後須拿掉保底。
 */
export function isTutorBondUnlocked(
    snapshot: Readonly<Pick<AcademyStateSnapshot, 'currentTurn'>>,
    tutorBonds: readonly number[] = [],
    rules: AcademyTutorGardenRules = TUTOR_GARDEN_RULES,
): boolean {
    if (tutorBonds.some((b) => Number.isFinite(b) && b >= rules.bondThreshold)) return true;
    return snapshot.currentTurn >= rules.fallbackFromTurn;
}

/** 目前各教官的羈絆值（庭園開放判定用）；羈絆任一達門檻就開放，回合保底另算（L4：羈絆接線） */
export function academyTutorBonds(snapshot: Readonly<AcademyStateSnapshot>): number[] {
    return academyCourseRoster(snapshot).map((m) => m.bond);
}

const REASON_KEYS: Readonly<Record<string, string>> = {
    'outing-season-limit': 'ui.academy.outingmenu.reason.seasonLimit',
    'no-negative-status': 'ui.academy.outingmenu.reason.noNegative',
};

/** 出遊事件池裡屬於四個去處的 placeKey（供測試與除錯；選單本身只用 ACADEMY_OUTING_DESTINATIONS） */
export function outingEventPlaceKeys(): string[] {
    return Array.from(new Set(outingEvents.outingEvents.map((e) => e.placeKey))).filter((k) => isOutingPlaceKey(k));
}

/** 建立外出／療養選單資料。不修改傳入的快照。 */
export function buildAcademyOutingMenuViewModel(
    snapshot: Readonly<AcademyStateSnapshot>,
    options: AcademyOutingMenuOptions = {},
): AcademyOutingMenuViewModel {
    const seasonIndex = seasonIndexOf(snapshot.currentTurn) + 1;
    const usedSeasons = normalizeOutingUsedSeasons(snapshot.outingUsedSeasons);
    const negativeStatuses = academyNegativeStatuses(snapshot);
    const state: OutingRecuperateState = { outingUsedSeasons: usedSeasons, negativeStatuses };

    const seasonOutingMax = ACADEMY_OUTING_RECUPERATE_RULES.outing.perSeasonMax;
    const usedThisSeason = usedSeasons.filter((s) => s === seasonIndex).length;
    const seasonOutingLeft = Math.max(0, seasonOutingMax - usedThisSeason);

    const outingBlock = outingBlockReason(state, seasonIndex);
    const outingEnabled = outingBlock === null;
    const bondOk = options.tutorBondUnlocked === true;
    const destinations: AcademyOutingDestinationRow[] = ACADEMY_OUTING_DESTINATIONS.map((d) => {
        if (!outingEnabled) {
            return { id: d.id, placeKey: d.placeKey, nameKey: d.nameKey, descKey: d.descKey, enabled: false, disabledReasonKey: REASON_KEYS[outingBlock as string] ?? null };
        }
        if (d.needsTutorBond && !bondOk) {
            return { id: d.id, placeKey: d.placeKey, nameKey: d.nameKey, descKey: d.descKey, enabled: false, disabledReasonKey: 'ui.academy.outingmenu.reason.tutorBond' };
        }
        return { id: d.id, placeKey: d.placeKey, nameKey: d.nameKey, descKey: d.descKey, enabled: true, disabledReasonKey: null };
    });

    const recuperateBlock = recuperateBlockReason(state);
    return {
        seasonIndex,
        seasonOutingMax,
        seasonOutingLeft,
        seasonLeftKey: 'ui.academy.outingmenu.seasonLeft',
        outingEnabled,
        outingDisabledReasonKey: outingBlock === null ? null : (REASON_KEYS[outingBlock] ?? null),
        destinations,
        recuperate: {
            enabled: recuperateBlock === null,
            disabledReasonKey: recuperateBlock === null ? null : (REASON_KEYS[recuperateBlock] ?? null),
            negativeStatuses,
        },
    };
}
