/**
 * 打聽消息：預設關；打聽得到才扣銀兩、只扣一次；扣不到不給情報；外交頁按鈕不壓到別的東西。
 */
import { assert, TestSuite } from './TestRunner';
import { createRivalWorld, NATION_DEFS } from '../assets/scripts/core/systems/RivalNations';
import { listIntelTiers, buildIntelReport, INTEL_PURCHASE_CANDIDATE, normalizeIntelPurchase, addsIntel, buyIntel } from '../assets/scripts/core/systems/IntelService';
import { normalizeWorldStageSave } from '../assets/scripts/core/systems/WorldStageDirector';
import { intelForecastFlagged, purchaseIntel, falseIntelFlagged, candidatePriceFlagged, intelOffers, plantRumor, resultActions, FALSE_INTEL_TUNING, type IntelShopPort } from '../assets/scripts/ui/coreux/IntelPurchaseModel';
import { diplomacyBoard } from '../assets/scripts/ui/coreux/DiplomacyLayout';
import { rivalText } from '../assets/scripts/ui/coreux/RivalText';
import { GameSession } from '../assets/scripts/core/managers/GameSession';
import { checkUxScreen, UX_TEST_SIZES } from './coreux/uxScreenCheck';

const nations = createRivalWorld().nations;
const names = Object.fromEntries(nations.map((n) => [n.id, n.id]));

function port(silver: number) {
    const paid: number[] = [];
    let money = silver;
    const value: IntelShopPort = {
        tr: (_key, zhTW, ...args) => args.reduce((s, a, i) => s.replace(`{${i}}`, a), zhTW),
        bought: new Map(),
        silver: async () => money,
        pay: async (amount) => { if (money < amount) return false; money -= amount; paid.push(amount); return true; },
        save: () => normalizeWorldStageSave(undefined), nextSeason: () => 5, locale: () => 'zh-TW',
    };
    return { value, paid };
}

/** 找一家每升一級都多得到東西的勢力 */
function richNation(p: IntelShopPort, all: Readonly<Record<string, string>>): string {
    const at = (id: string, tierId: string) => {
        const r = buyIntel({ nationId: id, tierId, wallet: { spend: () => true }, nextSeason: p.nextSeason(), nations, nationNames: all, save: p.save(), purchase: INTEL_PURCHASE_CANDIDATE });
        if (!r.ok) throw new Error(r.reason);
        return r.report;
    };
    return Object.keys(all).find((id) => at(id, 'rumor').reliable && addsIntel(at(id, 'rumor'), at(id, 'scout')) && addsIntel(at(id, 'scout'), at(id, 'spy')))!;
}

export function createIntelShopSuite(): TestSuite {
    const suite = new TestSuite('IntelShop（打聽消息）');

    suite.test('預設關：要預覽建置且網址帶 intelForecast=1', () => {
        assert.isFalse(intelForecastFlagged(false, '?intelForecast=1'));
        assert.isFalse(intelForecastFlagged(true, ''));
        assert.isTrue(intelForecastFlagged(true, '?intelForecast=1'));
    });

    suite.test('三檔各扣資料檔的銀兩一次，有情報可看', async () => {
        for (const tier of listIntelTiers()) {
            const p = port(1000);
            const r = await purchaseIntel(p.value, nations, names, 'wu', tier.id);
            assert.isTrue(r.ok && r.lines.length >= 2, tier.id);
            assert.equals(String(tier.cost), p.paid.join());
        }
    });

    suite.test('滅亡、不存在的勢力：不扣款', async () => {
        const fallen = nations.map((n) => (n.id === 'wu' ? { ...n, fallen: true } : n));
        for (const [list, id] of [[fallen, 'wu'], [nations, 'nobody']] as const) {
            const p = port(1000);
            const r = await purchaseIntel(p.value, list, names, id, 'spy');
            assert.equals('unavailable', r.ok ? '' : r.reason);
            assert.equals(0, p.paid.length);
        }
    });

    suite.test('同季同檔再看不扣款；換季才再收', async () => {
        const p = port(2000);
        let season = 5;
        p.value.nextSeason = () => season;
        p.value.purchase = INTEL_PURCHASE_CANDIDATE;
        const first = await purchaseIntel(p.value, nations, names, 'wu', 'rumor');
        const again = await purchaseIntel(p.value, nations, names, 'wu', 'rumor');
        assert.equals('25', p.paid.join());
        assert.equals(first.ok ? first.lines.join() : 'x', again.ok ? again.lines.join() : 'y');
        season = 6;
        await purchaseIntel(p.value, nations, names, 'wu', 'rumor');
        assert.equals('25,25', p.paid.join());
    });

    suite.test('假消息：預設關、要暗線、每季每勢力一次、不足不放', async () => {
        assert.isFalse(falseIntelFlagged(false, '?falseIntel=1'));
        assert.isFalse(falseIntelFlagged(true, '?intelForecast=1'));
        const p = port(FALSE_INTEL_TUNING.cost);
        let unlocks: string[] = [];
        p.value.falseIntel = { unlocks: () => unlocks, planted: new Map(), random: () => 0 };
        assert.equals('unavailable', await plantRumor(p.value, nations, 'wu'));
        assert.equals(0, p.paid.length);
        unlocks = ['false_intel_channel'];
        assert.equals('ok', await plantRumor(p.value, nations, 'wu'));
        assert.equals('unavailable', await plantRumor(p.value, nations, 'wu'));
        assert.equals('no_silver', await plantRumor(p.value, nations, 'shu'));
        assert.equals(1, p.value.falseIntel.planted.size);
        assert.equals(String(FALSE_INTEL_TUNING.cost), p.paid.join());
    });

    suite.test('結果彈窗的下一步按鈕：最多三顆，沒有防守畫面就不放那顆', () => {
        const go = () => {};
        assert.equals('intel.defend,intel.diplomacy,intel.rumor_false', resultActions({ defend: go, diplomacy: go }, true).join());
        assert.equals('intel.diplomacy', resultActions({ diplomacy: go }, false).join());
        assert.equals('', resultActions(undefined, false).join());
    });

    suite.test('候選檔位：預設關；25 只答有無動靜、120 有件數', async () => {
        assert.isFalse(candidatePriceFlagged(false, '?intelPrice=v2'));
        assert.isFalse(candidatePriceFlagged(true, ''));
        assert.equals('25,60,120', INTEL_PURCHASE_CANDIDATE.tiers.map((x) => x.cost).join());
        const events = [{ nationId: 'wu', kind: 'war', targetNationId: 'player', season: 5 }] as never;
        const cheap = buildIntelReport(events, 'wu', 5, INTEL_PURCHASE_CANDIDATE.tiers[0]);
        assert.equals('moving', cheap.direction);
        assert.isTrue(cheap.kinds === undefined && cheap.actions === undefined);
        assert.equals('quiet', buildIntelReport(events, 'shu', 5, INTEL_PURCHASE_CANDIDATE.tiers[0]).direction);
        const p = port(1000);
        p.value.purchase = INTEL_PURCHASE_CANDIDATE;
        await purchaseIntel(p.value, nations, names, 'wu', 'spy');
        assert.equals('120', p.paid.join());
    });

    suite.test('補差額升級：25→60 付 35、60→120 付 60；舊內容保留；低檔免費重看', async () => {
        const p = port(1000);
        p.value.purchase = INTEL_PURCHASE_CANDIDATE;
        p.value.nextSeason = () => 7;
        const id = richNation(p.value, names);
        const first = await purchaseIntel(p.value, nations, names, id, 'rumor');
        assert.equals('0,35,95', intelOffers(p.value, id).map((o) => o.due).join());
        await purchaseIntel(p.value, nations, names, id, 'scout');
        assert.equals('0,60', intelOffers(p.value, id).map((o) => o.due).join());
        const top = await purchaseIntel(p.value, nations, names, id, 'spy');
        await purchaseIntel(p.value, nations, names, id, 'rumor');
        assert.equals('25,35,60', p.paid.join());
        assert.isTrue(top.ok && first.ok && top.lines.includes('探子回報更詳細的消息') && top.lines.includes('先前聽到的：'));
    });

    suite.test('直接買 60 沒中方向：只收 25、記成便宜級、說明原因；中了照收 60', async () => {
        const directionAt = (season: number, id: string) => {
            const r = buyIntel({ nationId: id, tierId: 'scout', wallet: { spend: () => true }, nextSeason: season, nations, nationNames: names, save: normalizeWorldStageSave(undefined), purchase: INTEL_PURCHASE_CANDIDATE });
            return r.ok ? r.report : undefined;
        };
        const find = (match: (d: string) => boolean): [number, string] => {
            for (let season = 1; season <= 60; season++) for (const id of Object.keys(names)) {
                const r = directionAt(season, id);
                if (r?.reliable && match(r.direction)) return [season, id];
            }
            throw new Error('找不到樣本');
        };
        for (const [match, paid, tierId] of [[(d: string) => d === 'moving', '25', 'rumor'], [(d: string) => d !== 'moving' && d !== 'quiet', '60', 'scout']] as const) {
            const [season, id] = find(match);
            const p = port(1000);
            p.value.purchase = INTEL_PURCHASE_CANDIDATE;
            p.value.nextSeason = () => season;
            const r = await purchaseIntel(p.value, nations, names, id, 'scout');
            assert.equals(paid, p.paid.join());
            assert.equals(tierId, p.value.bought.get(`${season}|${id}`)!.tierId);
            assert.equals(tierId === 'rumor', r.ok && r.lines.includes('方向沒打聽到，只收 25 銀兩。'));
        }
    });

    suite.test('沒有比已知多就不收錢：同樣有動靜、同樣沒動靜；多了方向或對象才收', () => {
        const base = { nationId: 'a', season: 1, tierId: 'x', reliable: true };
        const moving = { ...base, direction: 'moving' as const };
        const quiet = { ...base, direction: 'quiet' as const };
        assert.isFalse(addsIntel(moving, moving));
        assert.isFalse(addsIntel(quiet, { ...quiet, kinds: [], actions: [] }));
        assert.isFalse(addsIntel({ ...base, direction: 'hostile' as const }, moving));
        assert.isFalse(addsIntel(moving, { ...moving, reliable: false, direction: 'unknown' as const }));
        assert.isTrue(addsIntel(moving, { ...base, direction: 'hostile' as const }));
        assert.isTrue(addsIntel(moving, { ...moving, actions: [{ kind: 'war' as const }] }));
        assert.isTrue(addsIntel(quiet, moving));
    });

    suite.test('連點只扣一次；餘額不足不扣、舊內容不變', async () => {
        const p = port(30);
        p.value.purchase = INTEL_PURCHASE_CANDIDATE;
        const id = richNation(p.value, names);
        let release = () => {};
        const pay = p.value.pay;
        p.value.pay = (n) => new Promise<void>((r) => { release = r; }).then(() => pay(n));
        const a = purchaseIntel(p.value, nations, names, id, 'rumor');
        const b = await purchaseIntel(p.value, nations, names, id, 'rumor');
        release();
        await a;
        assert.equals('25', p.paid.join());
        assert.isFalse(b.ok);
        p.value.pay = pay;
        const short = await purchaseIntel(p.value, nations, names, id, 'scout');
        assert.equals('no_silver', short.ok ? '' : short.reason);
        assert.equals('25', p.paid.join());
        assert.equals('rumor', p.value.bought.get(`5|${id}`)!.tierId);
    });

    suite.test('高級不輸低級：同季同國，低檔說得準的高檔一定也準；候選檔位通過遞增檢查', () => {
        normalizeIntelPurchase(INTEL_PURCHASE_CANDIDATE);
        const events = nations.map((n) => ({ nationId: n.id, kind: 'war', targetNationId: 'player', season: 1 })) as never;
        for (let season = 1; season <= 200; season++) for (const n of nations) {
            const [low, mid, high] = INTEL_PURCHASE_CANDIDATE.tiers.map((t) => buildIntelReport(events, n.id, season, t));
            if (low.reliable) assert.isTrue(mid.reliable && mid.direction !== 'quiet');
            if (mid.reliable) assert.isTrue(high.reliable);
            if (mid.direction === 'hostile') assert.equals('hostile', high.direction);
        }
    });

    suite.test('下一季序號＝目前 +1（換季先推進時間才抽事件）', () => {
        const get = Object.getOwnPropertyDescriptor(GameSession.prototype, 'nextSeasonIndex')!.get!;
        assert.equals(8, get.call({ _clock: { state: { totalSeasonsElapsed: 7 } } }));
    });

    suite.test('銀兩不足：不給情報', async () => {
        const p = port(10);
        const r = await purchaseIntel(p.value, nations, names, 'wu', 'rumor');
        assert.equals('no_silver', r.ok ? '' : r.reason);
    });

    suite.test('外交頁：開著才有按鈕，各尺寸版面檢查', () => {
        const t = rivalText();
        const state = { nations, leader: (id: string) => ({ id: NATION_DEFS.find((d) => d.id === id)!.leaderId, name: '孫權' }), selected: 'wu', scroll: 0, gold: 3200, season: 4, wanted: null, note: '' };
        const has = (intel?: string) => diplomacyBoard(1920, 1080, { ...state, intel }, t).items.some((d) => d.k === 'button' && d.name === 'BtnIntel');
        assert.isFalse(has(undefined));
        assert.isTrue(has('打聽消息'));
        const bad: string[] = [];
        for (const size of UX_TEST_SIZES) {
            const board = diplomacyBoard(size.w, size.h, { ...state, intel: '打聽消息' }, t, size.insets);
            const found = checkUxScreen(size, board.frame, board.items);
            bad.push(...found);
        }
        assert.equals('', bad.join('\n'));
    });
    return suite;
}
