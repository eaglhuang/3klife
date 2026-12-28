/**
 * CityUpgradeService — 城市升級的介面層（v66，純 TS，不載入引擎）。
 *
 * 三支函式：
 * - getCityScale(cityId)：讀目前規模（只讀）。
 * - checkUpgrade(cityId)：檢查能不能升（只讀，不改狀態）。
 * - performUpgrade(cityId)：按下當刻重驗 checkUpgrade，ok 才執行；失敗不改狀態、不播動畫。
 *
 * 數值來源：dataSource()。本輪只有 FakeSource（CityStatusFake.ts 假資料）與 CloudSource（stub）。
 * 硬規定：cityPagesOn() 為 true 且來源是 FakeSource 時，getCityScale 與 performUpgrade
 *        一律回 { ok:false, reason:'fake-source-blocked' }，不可用假資料正式跑。
 * 畫面不自己算數值；升級前後與獲得項目全部由本檔回傳。
 */
import { cityPagesOn } from './CityPagesFlag';
import {
    buildFakeCityStatus,
    ORDER_PAUSE_BELOW,
    stageRule,
    STAT_LABEL_ZH,
    TIER_NAME_ZH,
    TIER_ORDER,
    upgradeChecklist,
    type CityStatusFake,
    type CityTier,
} from './CityStatusFake';

/** 假資料城的 id（CityStatusFake.buildFakeCityStatus 固定為襄陽） */
export const FAKE_CITY_ID = 'xiangyang';

export interface CityScaleInfo {
    readonly scale: CityTier;
    /** 規模序號：殘破小鎮 0 … 都城 4 */
    readonly tier: number;
    /** 中文名（畫面用；正式文字之後走 i18n，見 docs 鍵名清單） */
    readonly name: string;
}

export interface UpgradeCost {
    readonly silver: number;
    readonly grain: number;
}

export type ScaleResult =
    | { readonly ok: true; readonly scale: CityTier; readonly tier: number; readonly name: string }
    | { readonly ok: false; readonly reason: string };

export type CheckResult =
    | { readonly ok: true; readonly next: CityScaleInfo; readonly cost: UpgradeCost }
    | { readonly ok: false; readonly reason: string; readonly reasons: readonly string[] };

export type PerformResult =
    | { readonly ok: true; readonly before: CityScaleInfo; readonly after: CityScaleInfo; readonly gained: readonly string[] }
    | { readonly ok: false; readonly reason: string; readonly reasons: readonly string[] };

export type LoadResult =
    | { readonly ok: true; readonly status: CityStatusFake }
    | { readonly ok: false; readonly reason: string };

export type ApplyResult =
    | { readonly ok: true; readonly after: CityStatusFake; readonly gained: readonly string[] }
    | { readonly ok: false; readonly reason: string };

/** 資料來源介面：換檔只改 dataSource() 回傳哪一個實作 */
export interface CityDataSource {
    /** 'fake'＝假資料（硬擋正式執行）；'cloud'＝雲端；'test'＝只給測試用的注入來源 */
    readonly kind: 'fake' | 'cloud' | 'test';
    load(cityId: string): LoadResult;
    /** 只有 checkUpgrade 通過後才會呼叫。失敗不得改任何狀態。 */
    apply(cityId: string, before: CityStatusFake): ApplyResult;
}

/** 下一階規模；都城回 null */
function nextTierOf(tier: CityTier): CityTier | null {
    const i = TIER_ORDER.indexOf(tier);
    return i < 0 || i >= TIER_ORDER.length - 1 ? null : TIER_ORDER[i + 1];
}

/** 純函式：把城況推到下一階（只回新物件，不寫任何狀態） */
function previewNext(before: CityStatusFake): ApplyResult {
    const next = nextTierOf(before.tier);
    const rule = stageRule(before.tier);
    if (!next || !rule) return { ok: false, reason: 'already-max' };
    const gained = rule.afterZh.split('、').map((s) => s.trim()).filter((s) => s.length > 0);
    return { ok: true, after: { ...before, tier: next }, gained };
}

/** 假資料來源：讀 buildFakeCityStatus；apply 只回預覽，不寫狀態 */
export const FAKE_SOURCE: CityDataSource = {
    kind: 'fake',
    load(cityId: string): LoadResult {
        if (cityId !== FAKE_CITY_ID) return { ok: false, reason: 'city-not-found' };
        return { ok: true, status: buildFakeCityStatus() };
    },
    apply(_cityId: string, before: CityStatusFake): ApplyResult {
        return previewNext(before);
    },
};

/**
 * 雲端來源 stub。TODO(cloud-merge)：正式合併時改接 origin/cloud/v66-r38 的
 * assets/scripts/core/systems/CityDevelopment.ts，對應 nextScaleOf、scaleOfTier、
 * checkCityUpgrade、applyCityUpgrade、cityDevEntryOf。本輪一律回 not-available。
 */
export const CLOUD_SOURCE: CityDataSource = {
    kind: 'cloud',
    load(): LoadResult {
        return { ok: false, reason: 'not-available' };
    },
    apply(): ApplyResult {
        return { ok: false, reason: 'not-available' };
    },
};

/**
 * 只給測試用：建立一個注入的來源（kind 'test'，不會被 cityPagesOn 硬擋）。
 * 正式程式不呼叫。
 */
export function createTestSource(status: CityStatusFake): CityDataSource {
    return {
        kind: 'test',
        load(cityId: string): LoadResult {
            if (cityId !== status.id) return { ok: false, reason: 'city-not-found' };
            return { ok: true, status };
        },
        apply(_cityId: string, before: CityStatusFake): ApplyResult {
            return previewNext(before);
        },
    };
}

let overrideSource: CityDataSource | null = null;

/** 只給測試用：覆寫來源（null＝恢復預設）。正式程式不呼叫。 */
export function setDataSourceForTest(src: CityDataSource | null): void {
    overrideSource = src;
}

/**
 * 來源切換點。正式合併時只改這一行：return CLOUD_SOURCE。
 * 本輪預設回 FAKE_SOURCE。
 */
export function dataSource(): CityDataSource {
    return overrideSource ?? FAKE_SOURCE;
}

/** 閘門：回傳擋下的原因；null 表示可以繼續 */
function gate(src: CityDataSource): string | null {
    if (!cityPagesOn()) return 'flag-off';
    if (src.kind === 'fake') return 'fake-source-blocked';
    return null;
}

function infoOf(tier: CityTier): CityScaleInfo {
    return { scale: tier, tier: TIER_ORDER.indexOf(tier), name: TIER_NAME_ZH[tier] };
}

/** 讀目前規模（只讀） */
export function getCityScale(cityId: string): ScaleResult {
    const src = dataSource();
    const blocked = gate(src);
    if (blocked) return { ok: false, reason: blocked };
    const loaded = src.load(cityId);
    if (!loaded.ok) return { ok: false, reason: loaded.reason };
    const info = infoOf(loaded.status.tier);
    return { ok: true, scale: info.scale, tier: info.tier, name: info.name };
}

/** 條件評估（純函式）：不足的項目列成代碼 */
function evaluate(s: CityStatusFake): CheckResult {
    const rule = stageRule(s.tier);
    const cl = upgradeChecklist(s);
    if (!rule || !rule.target || !cl) return { ok: false, reason: 'already-max', reasons: ['already-max'] };
    const reasons: string[] = [];
    if (s.besieged) reasons.push('besieged');
    if (s.stats.order < ORDER_PAUSE_BELOW) reasons.push('order-low');
    if (!cl.expDone) reasons.push('exp-short');
    for (const c of cl.conditions) {
        if (!c.done) reasons.push(`cond-${c.stat}`);
    }
    if (reasons.length > 0) return { ok: false, reason: reasons[0], reasons };
    return {
        ok: true,
        next: infoOf(rule.target),
        cost: { silver: rule.costSilver, grain: rule.costGrain },
    };
}

/** 檢查能不能升（只讀，不改狀態） */
export function checkUpgrade(cityId: string): CheckResult {
    const src = dataSource();
    const blocked = gate(src);
    if (blocked) return { ok: false, reason: blocked, reasons: [blocked] };
    const loaded = src.load(cityId);
    if (!loaded.ok) return { ok: false, reason: loaded.reason, reasons: [loaded.reason] };
    return evaluate(loaded.status);
}

/**
 * 執行升級：按下當刻重新 load＋重驗 checkUpgrade；ok 才 apply。
 * 失敗不改狀態、不播動畫（呼叫端看 ok 再播）。
 */
export function performUpgrade(cityId: string): PerformResult {
    const src = dataSource();
    const blocked = gate(src);
    if (blocked) return { ok: false, reason: blocked, reasons: [blocked] };
    const loaded = src.load(cityId);
    if (!loaded.ok) return { ok: false, reason: loaded.reason, reasons: [loaded.reason] };
    const check = evaluate(loaded.status);
    if (!check.ok) return { ok: false, reason: check.reason, reasons: check.reasons };
    const out = src.apply(cityId, loaded.status);
    if (!out.ok) return { ok: false, reason: out.reason, reasons: [out.reason] };
    return {
        ok: true,
        before: infoOf(loaded.status.tier),
        after: infoOf(out.after.tier),
        gained: out.gained,
    };
}

/** 失敗代碼的中文備援（畫面用；i18n 鍵為 city.upgrade.reason.<代碼>） */
export function reasonZh(code: string): string {
    if (code.startsWith('cond-')) {
        const stat = code.slice('cond-'.length) as keyof typeof STAT_LABEL_ZH;
        return `${STAT_LABEL_ZH[stat] ?? stat} 未達標`;
    }
    switch (code) {
        case 'exp-short': return '城市經驗不足';
        case 'besieged': return '城池被圍，暫停升級';
        case 'order-low': return '治安太低，暫停升級';
        case 'already-max': return '已是最高規模';
        case 'flag-off': return '功能未開啟';
        case 'fake-source-blocked': return '假資料不可正式升級';
        case 'city-not-found': return '找不到此城';
        case 'not-available': return '雲端尚未接通';
        default: return code;
    }
}
