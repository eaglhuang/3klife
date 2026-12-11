// @spec-source → 學府外出／療養選單（academy-gap-audit-1211 A2）；doc_spec_1570 §7、§8；畫面稿 18-外出、19-療養
/**
 * AcademyOutingMenuView — 學府外出／療養選單畫面（獨立元件，純邏輯，不依賴 cc）。
 *
 * 做三件事：
 * 1. 列出五個選項：市場、茶館、山丘、庭園四個去處與療養。去處名稱沿用 ui.academy.outing.place.*，
 *    舊的河畔、寺廟已併入山丘、庭園（AcademyOutingPlaces），這裡不會再出現。
 * 2. 每項附上心情／體力的預期變化（外出取自 AcademyOutingPreview，療養取自療養規則檔），
 *    以及目前能不能去；不能去就帶出原因（判定全沿用 AcademyOutingMenuViewModel）。
 * 3. 點選只回呼 onPick(id)，不碰引擎；是否真的出發由接線端決定。
 *
 * 輸出 AcademyFlowViewState，節點 id 見 academy-outing-menu-main.json，由 applyFlowView 套用。
 * 所有函式都是純函式：不修改傳入的快照。
 */
import { ACADEMY_OUTING_RECUPERATE_RULES } from '../../core/systems/nurture/AcademyOutingRecuperate';
import { buildAcademyOutingMenuViewModel } from '../../core/systems/nurture/AcademyOutingMenuViewModel';
import { buildAcademyOutingPreview } from '../../core/systems/nurture/AcademyOutingPreview';
import {
    ACADEMY_OUTING_PLACE_IDS,
    canonicalOutingPlaceId,
    type AcademyOutingPlaceId,
} from '../../core/systems/nurture/AcademyOutingPlaces';
import type { AcademyStateSnapshot } from '../../core/systems/nurture/AcademyTypes';
import type { AcademyFlowTextLookup, AcademyFlowViewState } from './AcademyFlowView';

/** 選單固定五列：四去處（順序同 AcademyOutingPlaces）＋療養 */
export type AcademyOutingMenuPickId = AcademyOutingPlaceId | 'recuperate';

export const ACADEMY_OUTING_MENU_ITEM_IDS: readonly AcademyOutingMenuPickId[] = [...ACADEMY_OUTING_PLACE_IDS, 'recuperate'];
export const ACADEMY_OUTING_MENU_SLOTS = ACADEMY_OUTING_MENU_ITEM_IDS.length;

const K = 'ui.academy.outingmenu.';

/** 語系檔還沒載入時的繁中後備字（與 zh-TW.json 同值，測試會對照） */
export const ACADEMY_OUTING_MENU_FALLBACK_ZH_TW: Readonly<Record<string, string>> = {
    [`${K}title`]: '外出與療養',
    [`${K}seasonLeft`]: '本季剩餘 {0} 次',
    [`${K}effect`]: '心情 {0}　體力 {1}',
    [`${K}close`]: '返回',
    [`${K}recuperate.name`]: '靜心療養',
    [`${K}recuperate.desc`]: '清掉負面狀態，體力大幅回復',
    [`${K}dest.market.desc`]: '逛市集、聽閒話',
    [`${K}dest.teahouse.desc`]: '喝茶聽說書、遇名士',
    [`${K}dest.hill.desc`]: '騎馬散心',
    [`${K}dest.tutor.desc`]: '該教官羈絆大幅增加',
    [`${K}reason.seasonLimit`]: '本季外出次數已用完',
    [`${K}reason.noNegative`]: '沒有負面狀態，不需要療養',
    [`${K}reason.tutorBond`]: '羈絆未達門檻',
    'ui.academy.outing.place.market': '集市',
    'ui.academy.outing.place.teahouse': '茶館',
    'ui.academy.outing.place.hill': '山坡',
    'ui.academy.outing.place.garden': '後園',
};

export interface AcademyOutingMenuRange {
    readonly min: number;
    readonly max: number;
}

export interface AcademyOutingMenuItem {
    readonly id: AcademyOutingMenuPickId;
    readonly kind: 'outing' | 'recuperate';
    readonly nameKey: string;
    readonly descKey: string;
    /** 預期心情變化 */
    readonly mood: AcademyOutingMenuRange;
    /** 預期體力變化 */
    readonly energy: AcademyOutingMenuRange;
    readonly enabled: boolean;
    /** 不能去的原因語系鍵；能去為 null */
    readonly reasonKey: string | null;
}

export interface AcademyOutingMenuModel {
    /** 本季還能外出幾次 */
    readonly seasonLeft: number;
    readonly items: readonly AcademyOutingMenuItem[];
}

export interface AcademyOutingMenuOptions {
    /** 與教官的羈絆是否已達門檻（庭園用）；未給視為未達 */
    readonly tutorBondUnlocked?: boolean;
}

/** 建立選單資料。不修改傳入的快照。 */
export function buildAcademyOutingMenuModel(
    snapshot: Readonly<AcademyStateSnapshot>,
    options: AcademyOutingMenuOptions = {},
): AcademyOutingMenuModel {
    const menu = buildAcademyOutingMenuViewModel(snapshot, options);
    const preview = buildAcademyOutingPreview(snapshot);

    const outingItems: AcademyOutingMenuItem[] = ACADEMY_OUTING_PLACE_IDS.map((placeId) => {
        const row = menu.destinations.find((d) => canonicalOutingPlaceId(d.id) === placeId);
        const place = preview.places.find((p) => p.placeId === placeId);
        if (row === undefined || place === undefined) {
            throw new Error(`AcademyOutingMenuView: 找不到去處 ${placeId} 的選單或預覽資料`);
        }
        return {
            id: placeId,
            kind: 'outing',
            nameKey: place.nameKey,
            descKey: row.descKey,
            mood: place.moodRange,
            energy: place.energyRange,
            enabled: row.enabled,
            reasonKey: row.disabledReasonKey,
        };
    });

    const rec = ACADEMY_OUTING_RECUPERATE_RULES.recuperate;
    const recuperate: AcademyOutingMenuItem = {
        id: 'recuperate',
        kind: 'recuperate',
        nameKey: `${K}recuperate.name`,
        descKey: `${K}recuperate.desc`,
        mood: { min: rec.moodDelta, max: rec.moodDelta },
        energy: { min: rec.energyGain.min, max: rec.energyGain.max },
        enabled: menu.recuperate.enabled,
        reasonKey: menu.recuperate.disabledReasonKey,
    };

    return { seasonLeft: menu.seasonOutingLeft, items: [...outingItems, recuperate] };
}

function textOf(lookup: AcademyFlowTextLookup, key: string, ...args: (string | number)[]): string {
    const localized = lookup(key);
    const template = localized === key ? (ACADEMY_OUTING_MENU_FALLBACK_ZH_TW[key] ?? key) : localized;
    return template.replace(/\{(\d+)\}/g, (match, index: string) => {
        const value = args[Number(index)];
        return value === undefined ? match : String(value);
    });
}

function signed(n: number): string {
    return n > 0 ? `+${n}` : String(n);
}

function rangeText(r: AcademyOutingMenuRange): string {
    return r.min === r.max ? signed(r.min) : `${signed(r.min)}～${signed(r.max)}`;
}

/** 把選單資料轉成畫面節點內容（文字、顯示、可點） */
export function academyOutingMenuView(
    model: Readonly<AcademyOutingMenuModel>,
    lookup: AcademyFlowTextLookup,
): AcademyFlowViewState {
    const texts: Record<string, string> = {
        outingMenuTitle: textOf(lookup, `${K}title`),
        outingMenuSeasonLeft: textOf(lookup, `${K}seasonLeft`, model.seasonLeft),
        outingMenuCloseLabel: textOf(lookup, `${K}close`),
    };
    const actives: Record<string, boolean> = {};
    const enabled: Record<string, boolean> = { outingMenuClose: true };

    for (let i = 0; i < ACADEMY_OUTING_MENU_SLOTS; i++) {
        const item = model.items[i];
        const present = item !== undefined;
        const blocked = present && !item.enabled && item.reasonKey !== null;
        texts[`outingItemName${i}`] = present ? textOf(lookup, item.nameKey) : '';
        texts[`outingItemDesc${i}`] = present ? textOf(lookup, item.descKey) : '';
        texts[`outingItemEffect${i}`] = present
            ? textOf(lookup, `${K}effect`, rangeText(item.mood), rangeText(item.energy))
            : '';
        texts[`outingItemReason${i}`] = blocked ? textOf(lookup, item.reasonKey as string) : '';
        actives[`outingItem${i}`] = present;
        actives[`outingItemReason${i}`] = blocked;
        enabled[`outingItem${i}`] = present && item.enabled;
    }
    return { texts, actives, enabled };
}

/**
 * 點選一列。只有存在且可去的列才回呼 onPick(id) 並回傳 true；
 * 不能去或不存在的 id 不回呼、回傳 false。這裡不改引擎、不改快照。
 */
export function pickAcademyOutingMenuItem(
    model: Readonly<AcademyOutingMenuModel>,
    id: AcademyOutingMenuPickId,
    onPick: (id: AcademyOutingMenuPickId) => void,
): boolean {
    const item = model.items.find((i) => i.id === id);
    if (item === undefined || !item.enabled) return false;
    onPick(item.id);
    return true;
}
