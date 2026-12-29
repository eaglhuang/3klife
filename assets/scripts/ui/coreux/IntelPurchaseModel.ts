// @spec-source → 情報購買（PROG-2-11359）；外交頁入口
/** IntelPurchaseModel — 打聽消息的流程（純 TS）。入口預設關；價格只用 intel-purchase.json。 */
import { PREVIEW } from 'cc/env';
import { plantFalseIntel, type FalseIntelResult } from '../../core/systems/FalseIntelService';
import { addsIntel, buyIntel, intelText, listIntelTiers, RUMOR_TUNING, type IntelMemo, type IntelReport, type IntelTier } from '../../core/systems/IntelService';
import type { NationState } from '../../core/systems/RivalNations';
import type { WorldStageSave } from '../../core/systems/WorldStageTypes';
import type { CityScoutText } from '../../core/systems/CityContract';

/** 只有預覽建置且網址帶 ?intelForecast=1 才開 */
export function intelForecastFlagged(preview: boolean = PREVIEW, search?: string): boolean {
    if (!preview) return false;
    const query = search ?? (globalThis as { location?: { search?: string } }).location?.search ?? '';
    return /[?&]intelForecast=1(&|$)/.test(query);
}

/** 假消息：花費與成功率在 intel-purchase.json（暫定） */
export const FALSE_INTEL_TUNING = RUMOR_TUNING;

/** 要先有打聽情報的預覽旗標，再加 ?falseIntel=1 */
export function falseIntelFlagged(preview: boolean = PREVIEW, search?: string): boolean {
    if (!preview) return false;
    const query = search ?? (globalThis as { location?: { search?: string } }).location?.search ?? '';
    return /[?&]falseIntel=1(&|$)/.test(query);
}

export interface FalseIntelPort {
    /** 任務解鎖清單（要有暗線才放得出去） */
    unlocks: () => readonly string[];
    planted: Map<string, FalseIntelResult>;
    random: () => number;
}

/** 情報呼應（內政提醒、外交標記）：預覽建置且網址帶 ?intelEcho=1 */
export function intelEchoFlagged(preview: boolean = PREVIEW, search?: string): boolean {
    if (!preview) return false;
    const query = search ?? (globalThis as { location?: { search?: string } }).location?.search ?? '';
    return /[?&]intelEcho=1(&|$)/.test(query);
}

export interface IntelShopPort {
    /** 翻譯（鍵＋繁中後備） */
    tr: (key: string, zhTW: string, ...args: string[]) => string;
    /** 本季打聽過的內容（鍵「季|勢力」） */
    bought: Map<string, IntelMemo>;
    /** 扣款到記帳之間壓住存檔，放行時一次寫入；沒給就不壓 */
    hold?: () => () => Promise<void>;
    /** 沒給就沒有假消息 */
    falseIntel?: FalseIntelPort;
    /** 目前銀兩 */
    silver: () => Promise<number>;
    /** 扣銀兩；不足回 false */
    pay: (amount: number) => Promise<boolean>;
    save: () => WorldStageSave;
    /** 下一季會向玩家宣戰的諸侯；沒給＝只看天下大勢 */
    raiders?: () => ReadonlySet<string>;
    /** 下一季序號 */
    nextSeason: () => number;
    locale: () => string;
}

export type IntelPurchase =
    | { readonly ok: true; readonly lines: readonly string[] }
    | { readonly ok: false; readonly reason: 'unavailable' | 'no_silver' | 'nothing_new' };

/** 這位諸侯打聽得到嗎（滅亡或不存在的打聽不到） */
export function canAskAbout(nations: readonly NationState[], nationId: string): boolean {
    return nations.some((n) => n.id === nationId && !n.fallen);
}

const memoKey = (port: IntelShopPort, nationId: string): string => `${port.nextSeason()}|${nationId}`;

export function boughtLines(port: IntelShopPort, nationId: string): readonly string[] | undefined {
    return port.bought.get(memoKey(port, nationId))?.lines;
}

export interface IntelOffer {
    readonly tier: IntelTier;
    /** 要付的銀兩；0＝已經買過的那一檔，直接看 */
    readonly due: number;
}

/** 沒買過：三檔原價；買過：那一檔免費重看，更高的檔位只補差額，低的不列 */
export function intelOffers(port: IntelShopPort, nationId: string): IntelOffer[] {
    const tiers = listIntelTiers();
    const memo = port.bought.get(memoKey(port, nationId));
    const owned = memo ? tiers.findIndex((t) => t.id === memo.tierId) : -1;
    if (owned < 0) return tiers.map((tier) => ({ tier, due: tier.cost }));
    return tiers.slice(owned).map((tier) => ({ tier, due: tier.cost - tiers[owned].cost }));
}

/** 同一本帳、同一季同一家正在扣款中就不收第二次 */
const paying = new WeakMap<object, Set<string>>();

function plant(port: IntelShopPort, nations: readonly NationState[], nationId: string, rng: () => number): FalseIntelResult | null {
    const f = port.falseIntel;
    if (!f || f.planted.has(nationId)) return null;
    const result = plantFalseIntel({
        nationId, season: port.nextSeason(), unlocks: f.unlocks(), nations, rng,
        config: { enabled: true, believeChance: FALSE_INTEL_TUNING.believeChance },
    });
    return result.ok ? result : null;
}

/** 有暗線、對方還在、本季沒放過才能放 */
export function canPlant(port: IntelShopPort, nations: readonly NationState[], nationId: string): boolean {
    return !!plant(port, nations, nationId, () => 1);
}

/** 假消息扣款中：同一本 planted、同一季同一家不收第二次（鍵＝季|勢力） */
const plantingBusy = new WeakMap<object, Set<string>>();

export async function plantRumor(port: IntelShopPort, nations: readonly NationState[], nationId: string): Promise<'ok' | 'no_silver' | 'unavailable'> {
    if (!canPlant(port, nations, nationId)) return 'unavailable';
    const planted = port.falseIntel!.planted;
    const key = `${port.nextSeason()}|${nationId}`;
    const busy = plantingBusy.get(planted) ?? new Set<string>();
    plantingBusy.set(planted, busy);
    if (busy.has(key)) return 'unavailable';
    busy.add(key);
    const release = port.hold?.();
    try {
        if (!(await port.pay(FALSE_INTEL_TUNING.cost))) return 'no_silver';
        const result = plant(port, nations, nationId, port.falseIntel!.random);
        if (result) planted.set(nationId, result);
        return 'ok';
    } finally {
        busy.delete(key);
        await release?.();
    }
}

export interface IntelShortcuts {
    /** 去內政畫面備戰；沒給就沒有這顆鈕 */
    defend?: () => void;
    /** 回外交畫面預選送禮 */
    diplomacy: () => void;
}

export type IntelResultAction = 'intel.defend' | 'intel.diplomacy' | 'intel.rumor_false';

/** 情報結果彈窗下面的按鈕，最多三顆（關閉走右上角） */
export function resultActions(shortcuts: IntelShortcuts | undefined, plantable: boolean): IntelResultAction[] {
    return [
        ...(shortcuts?.defend ? ['intel.defend' as const] : []),
        ...(shortcuts ? ['intel.diplomacy' as const] : []),
        ...(plantable ? ['intel.rumor_false' as const] : []),
    ];
}

/** 先確認打聽得到、算出預測，最後才扣銀兩；扣不到就什麼都不給 */
export async function purchaseIntel(
    port: IntelShopPort, nations: readonly NationState[], names: Readonly<Record<string, string>>, nationId: string, tierId: string,
): Promise<IntelPurchase> {
    const key = memoKey(port, nationId);
    const memo = port.bought.get(key);
    const offer = intelOffers(port, nationId).find((o) => o.tier.id === tierId);
    // 買過更高或同一檔：免費重看
    if (memo && (!offer || offer.due <= 0)) return { ok: true, lines: memo.lines };
    const result = buyIntel({
        nationId, tierId, wallet: { spend: () => true }, nextSeason: port.nextSeason(), nations, nationNames: names, save: port.save(), ...(port.raiders ? { raiders: port.raiders() } : {}),
    });
    if (!offer || !result.ok) return { ok: false, reason: 'unavailable' };
    // 補差額卻沒有比已知多就不收錢
    if (memo && !addsIntel(memo.report, result.report)) return { ok: false, reason: 'nothing_new' };
    // 直接買中級但方向沒打聽到：拿到的和便宜級一樣，只收便宜級的價、記成便宜級
    let { tier, due } = offer;
    let report = result.report;
    let note = '';
    const cheap = listIntelTiers().find((t) => t.detail === 'presence');
    if (!memo && cheap && tier.detail === 'direction' && report.direction === 'moving') {
        tier = cheap;
        due = cheap.cost;
        report = { ...report, tierId: cheap.id };
        note = port.tr('ui.intel.mid_downgrade', '方向沒打聽到，只收 {0} 銀兩。', String(due));
    }
    const busy = paying.get(port.bought) ?? new Set<string>();
    paying.set(port.bought, busy);
    if (busy.has(key)) return { ok: false, reason: 'unavailable' };
    busy.add(key);
    const release = port.hold?.();
    try {
        if (!(await port.pay(due))) return { ok: false, reason: 'no_silver' };
        const own = reportLines(port, report, tier, names);
        const lines = memo ? [
            port.tr('ui.intel.upgraded', '探子回報更詳細的消息'), ...own,
            port.tr('ui.intel.earlier', '先前聽到的：'), ...memo.own.slice(1),
        ] : note ? [...own, note] : own;
        port.bought.set(key, { tierId: tier.id, own, lines, report });
        return { ok: true, lines };
    } finally {
        busy.delete(key);
        await release?.();
    }
}

/** 打探城（city-tribute）的情報文字：與情報購買同一套 reportLines，同一句話同一份記錄 */
export function cityScoutTextOf(port: Pick<IntelShopPort, 'tr' | 'locale'>, names: Readonly<Record<string, string>>): CityScoutText {
    return (report, tier) => {
        const lines = reportLines(port, report, tier, names);
        return { own: lines, lines };
    };
}

/** intelLines 之外多「有動靜」與件數兩句 */
export function reportLines(port: Pick<IntelShopPort, 'tr' | 'locale'>, report: IntelReport, tier: IntelTier, names: Readonly<Record<string, string>>): string[] {
    if (report.direction === 'moving') {
        return [intelText('intel.season', port.locale()).replace('{season}', String(report.season)), port.tr('ui.intel.dir_moving', '下一季會有動靜')];
    }
    const lines = intelLines(report, tier, names, port.locale());
    if (report.actions?.length) lines.push(port.tr('ui.intel.scale', '這一季共 {0} 件動作', String(report.actions.length)));
    return lines;
}

export function intelLines(report: IntelReport, tier: IntelTier, names: Readonly<Record<string, string>>, locale: string): string[] {
    const t = (key: string): string => intelText(key, locale);
    const lines = [t('intel.season').replace('{season}', String(report.season))];
    if (!report.reliable) return [...lines, t('intel.dir.unknown')];
    lines.push(t(`intel.dir.${report.direction}`));
    if (report.kinds) {
        const kinds = report.kinds.map((k) => t(`intel.kind.${k}`)).join('、');
        lines.push(kinds ? t('intel.kinds.line').replace('{kinds}', kinds) : t('intel.kinds.none'));
    }
    for (const action of report.actions ?? []) {
        const id = action.targetNationId;
        const target = id === 'player' ? t('intel.target.player') : (id ? names[id] ?? id : '');
        lines.push(target ? t('intel.target.line').replace('{target}', target).replace('{kind}', t(`intel.kind.${action.kind}`)) : t(`intel.kind.${action.kind}`));
    }
    if (report.actions && report.actions.length === 0) lines.push(t('intel.target.none'));
    return lines;
}
