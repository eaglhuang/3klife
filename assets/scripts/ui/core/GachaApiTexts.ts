// @spec-source → 轉蛋系統.md (doc_spec_0042)；PROG-2-9024（轉蛋畫面文字改讀標準 API 的池資料）
/**
 * 把 GachaApi 的池資料轉成轉蛋畫面的節點文字（純函式，不依賴 cc）：
 * 單抽／十連價格、該池貨幣餘額、限定池焦點武將與剩餘時間、保底進度。
 *
 * Unity 對照：Presenter 把 DTO 轉成 View 的字串。
 */
import { gachaCostFor, pickPullCurrency, type GachaCurrencyId, type GachaPoolDto, type GachaWalletDto } from '../../core/gacha/GachaApi';
import { GACHA_NODES, GACHA_RATE_NODES, GACHA_RATE_ROWS, type GachaPoolDef } from './GachaScreenNodes';
import { destinyProgressLine, gachaPityTargetKey, pityProgressLine } from '../../core/systems/GachaPoolGuide';
import { zhOnly, type ZhTr } from '../../shared/ZhTr';

export const GACHA_CURRENCY_LABEL: Readonly<Record<GachaCurrencyId, string>> = {
    gems: '靈玉', gold: '黃金', tickets: '召喚券', bronze: '銅錢符', oracle: '求籤令', mentorTickets: '教官券', scorePoints: '積分',
};

/** 貨幣名的翻譯鍵：與既有鍵共用（靈玉、黃金、求籤令…），沒有的才用新鍵 */
const GACHA_CURRENCY_KEY: Readonly<Record<GachaCurrencyId, string>> = {
    gems: 'UI_SHOP_TAB_GEM', gold: 'UI_SHOP_TAB_GOLD', tickets: 'ui.gacha.currency.tickets', bronze: 'ui.gacha.currency.bronze',
    oracle: 'item.name.ITEM_ORACLE', mentorTickets: 'item.name.mentorTickets', scorePoints: 'UI_SHOP_TAB_SCORE',
};

/** 貨幣名（走翻譯，缺譯用繁中原文） */
export function gachaCurrencyLabel(id: GachaCurrencyId, tr: ZhTr = zhOnly): string {
    return tr(GACHA_CURRENCY_KEY[id], GACHA_CURRENCY_LABEL[id]);
}

const HOUR_MS = 60 * 60 * 1000;

/** 剩餘時間：「剩 3 天 5 時」／「剩 5 時」 */
export function formatRemaining(endsAtMs: number, nowMs: number, tr: ZhTr = zhOnly): string {
    const hours = Math.max(0, Math.floor((endsAtMs - nowMs) / HOUR_MS));
    const days = Math.floor(hours / 24);
    return days > 0
        ? tr('ui.gacha.remain.dh', '剩 {0} 天 {1} 時', String(days), String(hours % 24))
        : tr('ui.gacha.remain.h', '剩 {0} 時', String(hours));
}

/** 右側面板與橫幅的動態內容：文字、要顯示／隱藏的節點、保底條比例（0..1） */
export interface GachaApiView {
    texts: Record<string, string>;
    actives: Record<string, boolean>;
    pityRatio: number;
    /** 「我的餘額」顯示的貨幣；抽完後輕量刷新用 */
    mainCurrency: GachaCurrencyId;
}

/** 稀有度顯示順序：UP 最前，再由高到低（對齊原稿機率格） */
const RATE_ORDER = ['UP', 'SSR', 'SR', 'R'];

function percentText(value: number): string {
    return `${Math.round(value * 100) / 100}%`;
}

/**
 * 名稱「名將召喚」→ 說明框標題「名將池說明」。
 * 左上說明框同時是天命商店入口（紅顏池不累計天命值；教官池開的是教官兌換頁），要在框上寫明，玩家才知道可以點。
 */
function briefTagOf(name: string, entry: string, tr: ZhTr = zhOnly): string {
    return tr('ui.gacha.brief.tag', '▸ {0}說明', name.replace(/召喚$/, '池')) + (entry ? tr('ui.gacha.brief.entry', ' ・ {0}', entry) : '');
}

/** 名字拆成兩字間留空（原稿「關　羽」的排法），三字以上照原樣 */
function spacedName(name: string): string {
    return name.length === 2 ? `${name[0]} ${name[1]}` : name;
}

/**
 * 橫幅主角武將：名字、立繪、說明框都從這一個函式取（PROG-2-9118）。
 * 限定池＝本期焦點武將；其他池＝池設定的展示武將。
 */
export function gachaHeroIdOf(pool: GachaPoolDef, dto: GachaPoolDto): string | null {
    return (pool.key === 'limited' ? dto.featuredGeneralIds[0] : dto.showcaseGeneralId) ?? null;
}

/**
 * 十連鈕下方小字：取獎池「最近的硬保底」（hardAt 最小的階）逐字寫出，數字與階級都來自獎池（reward.pools），不寫死。
 * 例：教官池 SR 第 10 抽、SSR 第 80 抽 → 「第 10 抽必出 SR 以上」。沒有獎池資料的舊池取小保底進度條（SSR）的抽數：「第 50 抽必出 SSR」。
 */
export function tenNoteOf(dto: Pick<GachaPoolDto, 'pities'> & { pity: Pick<GachaPoolDto['pity'], 'max'> & { label?: string } }, tr: ZhTr = zhOnly): string {
    const nearest = (dto.pities ?? []).slice().sort((a, b) => a.hardAt - b.hardAt)[0];
    if (!nearest) {
        // 沒有獎池資料的舊池：保底進度條本身就是 SSR 小保底（pity.max 抽必出），照實寫，不再誤稱 SR 以上
        const tier = /^SR\b/.test(dto.pity.label ?? '') ? tr('ui.gacha.tier.above', '{0} 以上', 'SR') : 'SSR';
        return tr('ui.gacha.ten.pity', '第 {0} 抽必出 {1}', String(dto.pity.max), tier);
    }
    const tier = nearest.tier === 'SSR' ? 'SSR' : tr('ui.gacha.tier.above', '{0} 以上', nearest.tier);
    return tr('ui.gacha.ten.pity', '第 {0} 抽必出 {1}', String(nearest.hardAt), tier);
}

/** 十連鈕下方的保底小字節點（原稿 GachaDs3_div_37） */
export const GACHA_TEN_NOTE_NODE = 'GachaDs3_div_37';

/**
 * 召喚券持有數與「我的餘額」兩處文字共用的來源：同一份錢包快照（PROG-2-9176）。
 * 抽完後只刷新這兩處（不重套整頁），避免畫面上「持有 N」與餘額各讀各的而數字不一致。
 */
export function gachaWalletLabelTexts(wallet: Readonly<Partial<GachaWalletDto>>, mainCurrency: GachaCurrencyId, tr: ZhTr = zhOnly): Record<string, string> {
    return {
        [GACHA_NODES.balance]: `${gachaCurrencyLabel(mainCurrency, tr)} ${(wallet[mainCurrency] ?? 0).toLocaleString('zh-TW')}`,
        [GACHA_NODES.ticketSummonLabel]: tr('ui.gacha.wallet.owned', '持有 {0}', (wallet.tickets ?? 0).toLocaleString('zh-TW')),
    };
}

export function gachaApiView(
    pool: GachaPoolDef,
    dto: GachaPoolDto,
    wallet: Readonly<GachaWalletDto>,
    nameOf: (generalId: string) => string,
    nowMs: number,
    tr: ZhTr = zhOnly,
): GachaApiView {
    const limited = pool.key === 'limited';
    // 限定池原稿顯示「天命值」（滿額換限定 SSR）；其他池顯示距小保底的進度
    const meterCur = limited ? dto.pity.destinyCurrent : dto.pity.current;
    const meterMax = limited ? dto.pity.destinyMax : dto.pity.max;
    // 「我的餘額」顯示下一次單抽會扣的那種貨幣（銅錢符不夠就顯示靈玉）；全部資源在畫面頂部資源列
    const spend = pickPullCurrency(dto, 1, wallet);
    const mainCurrency = spend.ok ? spend.currency : dto.currencies[0];
    // 十連價依貨幣不同（靈玉十連九折，PROG-2-12540）：顯示十連實際會扣的那種貨幣的價；券一抽一張，價格框改看靈玉
    const tenPick = pickPullCurrency(dto, 10, wallet);
    const tenShown = tenPick.ok ? tenPick.currency : mainCurrency;
    const tenCurrency: GachaCurrencyId = tenShown === 'tickets' && dto.currencies.includes('gems') ? 'gems' : tenShown;
    const tenCost = gachaCostFor(dto, tenCurrency, 10);
    const heroId = gachaHeroIdOf(pool, dto);
    const heroName = heroId ? nameOf(heroId) : '';
    const [briefFirst] = dto.brief.split('\n');

    const texts: Record<string, string> = {
        [GACHA_NODES.briefTag]: briefTagOf(dto.name, pool.key === 'support' ? tr('ui.gacha.brief.toSupport', '點此兌換教官卡') : pool.key !== 'legendary' ? tr('ui.gacha.brief.toDestiny', '點此開天命商店') : '', tr),
        [GACHA_NODES.briefLine]: limited && heroName ? `${briefFirst}\n${tr('ui.gacha.brief.up', '本期 UP：{0}　機率提升', heroName)}` : dto.brief,
        [GACHA_NODES.rpPoolName]: dto.name,
        [GACHA_NODES.rpPoolSub]: dto.sub,
        [GACHA_NODES.rpPoolBadge]: dto.badge,
        [GACHA_NODES.pityTitle]: limited ? tr('ui.gacha.pity.destiny', '天命值') : dto.pity.label,
        [GACHA_NODES.pityRemain]: String(Math.max(0, meterMax - meterCur)),
        [GACHA_NODES.pityFillLabel]: `${meterCur} / ${meterMax}`,
        // 價格框是原稿的窄數字框（貨幣圖示在框外），只放數字
        [GACHA_NODES.pullSingleCost]: String(dto.singleCost),
        [GACHA_NODES.pullTenCost]: String(tenCost),
        [GACHA_NODES.pullTenOriginalCost]: String(dto.singleCost * 10),
        ...gachaWalletLabelTexts(wallet, mainCurrency, tr),
        // 十連鈕下方小字：只寫程式真的有的保底（累計每 N 抽必出 SR 以上；十連本身沒有額外保底，原稿「必得 SR 以上 1 名」程式沒做）
        [GACHA_TEN_NOTE_NODE]: tenNoteOf(dto, tr),
        [GACHA_NODES.goldSummonLabel]: '×500',
        [pool.eventChip]: limited
            ? tr('ui.gacha.chip.limited', '★ 本期限定 · {0}', dto.endsAtMs ? formatRemaining(dto.endsAtMs, nowMs, tr) : tr('ui.gacha.chip.period', '期間限定'))
            : (dto.showcaseIsUp ? dto.series.replace(/常設$/, tr('ui.gacha.chip.up', '本期 UP')) : dto.series),
        // 保底進度一行：各池讀自己的保底計數（PROG-2-11143）；限定池顯示天命值
        [pool.guarantee]: limited
            ? destinyProgressLine(dto.pity.destinyCurrent, dto.pity.destinyMax)
            : pityProgressLine({ current: dto.pity.current, max: dto.pity.max, targetKey: gachaPityTargetKey(dto.pity.label) })
                + (dto.summonPity ? `\n${tr('ui.gacha.summon.line', '金／券保底 {0} / {1}', String(dto.summonPity.sinceSsr), String(dto.summonPity.hardAt))}` : ''),
    };
    if (heroName) texts[pool.heroName] = spacedName(heroName);
    if (limited) texts[pool.heroTitle] = tr('ui.gacha.hero.limited', '本期限定 · 限定 SSR');
    // 原稿稱號是示意主角的（支援卡池原稿寫「吳宮秘書」卻展示別人），沒有逐人稱號資料前改成不指名的池別稱號
    else if (pool.key === 'support') texts[pool.heroTitle] = tr('ui.gacha.hero.support', '培育後盾 · SSR 教官卡');

    const actives: Record<string, boolean> = {
        // 十連沒打折時不顯示刪除線原價
        [GACHA_NODES.pullTenOriginalCost]: dto.singleCost * 10 !== tenCost,
        // 黃金召喚、召喚券召喚只有名將池能用，其他池看得到卻按不動的鈕直接隱藏（PROG-2-9118）
        [GACHA_NODES.goldSummon]: pool.key === 'general',
        [GACHA_NODES.ticketSummon]: pool.key === 'general',
    };
    const rates = dto.rates.slice().sort((a, b) => RATE_ORDER.indexOf(a.rarity) - RATE_ORDER.indexOf(b.rarity));
    for (let i = 0; i < GACHA_RATE_ROWS; i++) {
        const nodes = GACHA_RATE_NODES(i);
        const rate = rates[i];
        actives[nodes.item] = !!rate;
        if (!rate) continue;
        texts[nodes.rarity] = rate.rarity;
        texts[nodes.pct] = percentText(rate.percent);
    }
    return { texts, actives, pityRatio: meterMax > 0 ? Math.min(1, meterCur / meterMax) : 0, mainCurrency };
}

/** 資料載入完成前的佔位字（#2811 第 6 項）：原稿模板寫死的保底、機率不可先露出 */
export const GACHA_LOADING_TEXT = '載入中…';
export const GACHA_LOADING_PLACEHOLDER = '--';

/**
 * 載入狀態：把原稿模板寫死的保底進度、保底說明、各池機率格蓋成佔位字，保底條歸零。
 * 真資料（gachaApiView）回來後會整批覆寫這些節點；沒回來就一直是載入狀態，不會露出誤導選擇的數字。
 */
export function gachaLoadingView(pool: GachaPoolDef, tr: ZhTr = zhOnly): { texts: Record<string, string>; actives: Record<string, boolean>; pityRatio: number } {
    const loading = tr('ui.gacha.loading', '載入中…');
    const texts: Record<string, string> = {
        [GACHA_NODES.pityFillLabel]: loading,
        [GACHA_NODES.pityRemain]: GACHA_LOADING_PLACEHOLDER,
        [pool.guarantee]: loading,
    };
    for (let i = 0; i < GACHA_RATE_ROWS; i++) {
        const nodes = GACHA_RATE_NODES(i);
        texts[nodes.rarity] = GACHA_LOADING_PLACEHOLDER;
        texts[nodes.pct] = GACHA_LOADING_PLACEHOLDER;
    }
    return { texts, actives: {}, pityRatio: 0 };
}

/** 相容舊呼叫：只要文字 */
export function gachaApiTexts(
    pool: GachaPoolDef,
    dto: GachaPoolDto,
    wallet: Readonly<GachaWalletDto>,
    nameOf: (generalId: string) => string,
    nowMs: number,
): Record<string, string> {
    return gachaApiView(pool, dto, wallet, nameOf, nowMs).texts;
}

/** 原稿固定寬度、但改填長度不一的動態文字的節點；畫面要讓它們依內容撐開，避免被裁 */
export function gachaAutoSizeNodes(pool: GachaPoolDef): string[] {
    return [
        GACHA_NODES.pullSingleCost, GACHA_NODES.pullTenCost, GACHA_NODES.pullTenOriginalCost,
        GACHA_NODES.briefTag, GACHA_NODES.briefLine,
        GACHA_NODES.rpPoolName, GACHA_NODES.rpPoolSub, GACHA_NODES.rpPoolBadge,
        GACHA_NODES.pityTitle, GACHA_NODES.pityRemain, GACHA_NODES.pityFillLabel,
        GACHA_NODES.goldSummonLabel, GACHA_NODES.ticketSummonLabel,
        pool.eventChip, pool.heroName, pool.heroTitle, pool.guarantee,
        ...Array.from({ length: GACHA_RATE_ROWS }, (_, i) => [GACHA_RATE_NODES(i).rarity, GACHA_RATE_NODES(i).pct]).flat(),
    ];
}
