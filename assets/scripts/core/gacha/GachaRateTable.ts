// @spec-source → 獎勵系統 Base 框架規格書 (doc_spec_1186) §12.4 機率公開；學府支援卡與教官池規格書 (doc_spec_1264) §23 TC-SUP-14；SUP-10（PROG-2-9243）
/**
 * GachaRateTable — 轉蛋「機率說明」的完整機率表（純函式，不依賴 cc）。
 *
 * 數字全部來自 reward.pools 的視圖（與抽樣同一份資料），這裡只把視圖排成幾列文字；
 * 畫面不寫任何機率常數。卡名由呼叫端傳入的 nameOf 解析（武將名冊、支援卡表各自提供）。
 */
import type { RewardPoolEntryView, RewardPoolView } from '../../shared/api/ApiCommands';
import { longRunTierRates } from './GachaLongRunRate';

/** 稀有度由高到低；不在表內的等階排最後 */
const TIER_ORDER: readonly string[] = ['SSR', 'SR', 'R'];

export interface GachaRateRow { title: string; detail: string }

/** 機率以百分比顯示：整數、一位、兩位、三位小數都不補多餘的 0（例：3%、1.5%、0.25%、0.756%） */
export function formatRatePercent(rate: number): string {
    const pct = Math.round(rate * 100000) / 1000;
    return `${pct}%`;
}

function entryText(e: RewardPoolEntryView, nameOf: (nameKey: string | null, entryId: string) => string): string {
    return `${nameOf(e.nameKey, e.entryId)} ${formatRatePercent(e.rate)}`;
}

/** 公示要多寫「含保底約多少」、兌換規則與舊抽數但書的獎池（使用者 12/26 裁決：教官池） */
export const RATE_EXTRA_POOL_ID = 'POOL_SUPPORT';

export const RATE_EXTRA_ZH_TEXT: Readonly<Record<string, string>> = {
    'gacha.support.rates.combined.title': '含保底機率',
    'gacha.support.rates.combined': 'SSR 含保底約 {0}%',
    'gacha.support.rates.exchange.title': '累計兌換',
    'gacha.support.rates.exchange.every': '每累計 {0} 抽可換一張自選 SSR，可重複',
    'gacha.support.rates.oldpulls.title': '舊抽數',
    'gacha.support.rates.oldpulls': '只計入早期紀錄的抽數；之後到本次改版前的不計',
};

export type RateTextLookup = (key: string, ...args: string[]) => string;

function extraText(lookup: RateTextLookup | undefined, key: string, ...args: string[]): string {
    const found = lookup ? lookup(key, ...args) : key;
    if (found && found !== key) return found;
    return RATE_EXTRA_ZH_TEXT[key].replace(/\{(\d+)\}/g, (_m, i: string) => args[Number(i)] ?? '');
}

/** 每列最多放幾張卡（列高固定，太長會被裁；超過就續到下一列） */
export const RATE_ROW_CARDS = 4;

/** 完整機率表：每個稀有度的 UP 與一般各自成列（一列最多 RATE_ROW_CARDS 張，逐張機率），再加保底與版本列 */
export function buildRateTableRows(view: RewardPoolView, nameOf: (nameKey: string | null, entryId: string) => string, lookup?: RateTextLookup, exchangeEvery?: number): GachaRateRow[] {
    const rows: GachaRateRow[] = [];
    const rank = (t: string): number => { const i = TIER_ORDER.indexOf(t); return i < 0 ? TIER_ORDER.length : i; };
    const ordered = [...view.tiers].sort((a, b) => rank(a.tier) - rank(b.tier));
    for (const tier of ordered) {
        const head = `${tier.tier} 共 ${formatRatePercent(tier.baseRate)}`;
        if (!view.public) { rows.push({ title: head, detail: '本池未公開逐張機率' }); continue; }
        const groups: Array<{ label: string; list: RewardPoolEntryView[] }> = [
            { label: 'UP', list: tier.entries.filter((e) => e.isUp) },
            { label: tier.entries.some((e) => e.isUp) ? '一般' : '全部', list: tier.entries.filter((e) => !e.isUp) },
        ];
        for (const g of groups) {
            for (let i = 0; i < g.list.length; i += RATE_ROW_CARDS) {
                const chunk = g.list.slice(i, i + RATE_ROW_CARDS);
                rows.push({
                    title: `${head}　${g.label}（${g.list.length} 張）${i > 0 ? ' 續' : ''}`,
                    detail: chunk.map((e) => entryText(e, nameOf)).join('　'),
                });
            }
        }
    }
    for (const p of view.pities) {
        const soft = p.softStartAt !== null ? `第 ${p.softStartAt} 抽起機率漸升，` : '';
        rows.push({ title: `${p.tier === 'SSR' ? 'SSR' : `${p.tier} 以上`} 保底`, detail: `${soft}第 ${p.hardAt} 抽必出（目前 ${p.counter} 抽，下一抽 ${formatRatePercent(p.nextPullRate)}）` });
    }
    if (view.poolId === RATE_EXTRA_POOL_ID) {
        const t = (key: string, ...args: string[]): string => extraText(lookup, key, ...args);
        const combined = (longRunTierRates(view).SSR ?? 0) * 100;
        rows.push({ title: t('gacha.support.rates.combined.title'), detail: t('gacha.support.rates.combined', combined.toFixed(2)) });
        // 兌換抽數由呼叫端讀獎池的累計設定傳入；本池沒有兌換就不寫
        if (exchangeEvery) rows.push({ title: t('gacha.support.rates.exchange.title'), detail: t('gacha.support.rates.exchange.every', String(exchangeEvery)) });
        rows.push({ title: t('gacha.support.rates.oldpulls.title'), detail: t('gacha.support.rates.oldpulls') });
    }
    if (view.disclosureVersion) rows.push({ title: '公開版本', detail: `${view.disclosureVersion}（機率與抽獎共用同一份資料）` });
    return rows;
}

/** 限定池 SSR 裡本期焦點的占比（同舊引擎 GACHA_UP_SHARE.SSR 與獎池 tierGroups） */
const LIMITED_UP_SHARE = 0.7;

/** 接伺服器時：獎池視圖是靜態群組，照本期焦點重分 SSR 的 UP／一般（伺服器抽的時候才套輪替） */
export function withFocusInRateView(view: RewardPoolView, featuredIds: readonly string[]): RewardPoolView {
    const tiers = view.tiers.map((tier) => {
        if (tier.tier !== 'SSR') return tier;
        const nUp = tier.entries.filter((e) => featuredIds.includes(e.entryId)).length;
        const nOther = tier.entries.length - nUp;
        if (nUp === 0 || nOther === 0) return tier;
        return {
            ...tier,
            entries: tier.entries.map((e) => {
                const isUp = featuredIds.includes(e.entryId);
                return { ...e, isUp, rate: isUp ? tier.baseRate * LIMITED_UP_SHARE / nUp : tier.baseRate * (1 - LIMITED_UP_SHARE) / nOther };
            }),
        };
    });
    return { ...view, tiers };
}

export interface LocalLimitedRateInput {
    poolId: string;
    entries: ReadonlyArray<{ id: string; tier: 'SSR' | 'SR' | 'R' }>;
    featuredIds: readonly string[];
    rates: Readonly<Record<'SSR' | 'SR' | 'R', number>>;
    pullCount: number;
    sinceSsr: number;
    /** 累計每第 N 抽至少 SR（舊引擎固定有） */
    srEvery: number;
    /** 有開 SSR 天井才給 */
    ssrHardAt?: number;
}

/** 沒接伺服器時限定池走舊引擎：機率表照舊引擎的名單、焦點與保底列，不借用伺服器獎池 */
export function localLimitedRateView(input: LocalLimitedRateInput): RewardPoolView {
    const tiers = TIER_ORDER.map((tier) => {
        const name = tier as 'SSR' | 'SR' | 'R';
        const members = input.entries.filter((e) => e.tier === name);
        const nUp = name === 'SSR' ? members.filter((e) => input.featuredIds.includes(e.id)).length : 0;
        const nOther = members.length - nUp;
        const upShare = nUp === 0 ? 0 : nOther === 0 ? 1 : LIMITED_UP_SHARE;
        return {
            tier: name,
            baseRate: input.rates[name],
            entries: members.map((e) => {
                const isUp = name === 'SSR' && input.featuredIds.includes(e.id);
                return { entryId: e.id, nameKey: `general.${e.id}`, isUp, rate: input.rates[name] * (isUp ? upShare / nUp : (1 - upShare) / nOther) };
            }),
        };
    });
    const srCounter = input.pullCount % input.srEvery;
    const pities = [{ tier: 'SR', softStartAt: null, hardAt: input.srEvery, counter: srCounter, nextPullRate: srCounter === input.srEvery - 1 ? 1 : input.rates.SSR + input.rates.SR }];
    if (input.ssrHardAt !== undefined) {
        const counter = Math.min(input.ssrHardAt - 1, Math.max(0, input.sinceSsr));
        pities.unshift({ tier: 'SSR', softStartAt: null, hardAt: input.ssrHardAt, counter, nextPullRate: counter === input.ssrHardAt - 1 ? 1 : input.rates.SSR });
    }
    return { poolId: input.poolId, public: true, tiers, pities } as unknown as RewardPoolView;
}
