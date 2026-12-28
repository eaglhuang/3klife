/**
 * 打探三檔（裁定 1940）：1／2／3 檔 ＝ rumor／scout／spy（25／60／120 銀）。
 * 每檔都給城的詳細數值，並給城主勢力同檔的情報（buyIntel 同一套結果，存本機 intelBought，不送伺服器）。
 * 扣款一次；次數與情報同一次存；同季同國已有同檔或更高就不重買、不降級；無主之城只開 1 檔。
 */
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { LegacyService } from '../assets/scripts/core/services/LegacyService';
import { PlayerSaveService, validatePlayerSaveSnapshot } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import { setPreviewUrlSwitches } from '../assets/scripts/core/systems/PreviewUrl';
import { cityTributeCatalog } from '../assets/scripts/core/systems/CityTribute';
import { clearScouts } from '../assets/scripts/core/systems/CityExtraSave';
import type { CityExtra } from '../assets/scripts/core/storage/SaveExtraFields';
import { buyIntel, listIntelTiers, type IntelReport } from '../assets/scripts/core/systems/IntelService';
import { worldTableView } from '../assets/scripts/core/world/CityStartOwners';
import { purchaseCityScout, type CityScoutPort } from '../assets/scripts/ui/city-tribute/CityTributeTableModel';
import { cityScoutTextOf } from '../assets/scripts/ui/coreux/IntelPurchaseModel';
import familyJson from '../assets/resources/data/family-config.json';
import { assert, TestSuite } from './TestRunner';

function gen(id: string): GeneralConfig {
    return { id, name: id, faction: 'shu', gender: '男', age: 30, hp: 1000, vitality: 100, maxVitality: 100, str: 70, int: 70, lea: 70, pol: 70, cha: 70, luk: 40, generalRank: 3, battleRecord: { wins: 0, losses: 0, draws: 0, merit: 0, kills: 0 } } as unknown as GeneralConfig;
}

function makeSession(adapter: MemoryStorageAdapter): GameSession {
    const session = new GameSession();
    session.setRosterStore(new InMemoryRosterStore([gen('a')]));
    session.setSaveService(new PlayerSaveService(adapter));
    session.setLifecycle(new LegacyService(adapter));
    session.setAutoSave(false);
    return session;
}

async function withFlag<T>(on: boolean, run: () => Promise<T> | T): Promise<T> {
    const g = globalThis as { location?: unknown };
    const was = g.location;
    g.location = { search: on ? '?cityTribute=1' : '' };
    setPreviewUrlSwitches(true);
    try { return await run(); } finally { g.location = was; setPreviewUrlSwitches(false); }
}

/** UI port：扣款走 wallet.spend 的同一條路（這裡直接扣家族銀兩帳本，並記下每次金額）；情報文字用同一套 reportLines */
function scoutPort(s: GameSession, calls: number[]): CityScoutPort {
    return {
        screen: s.cityScreen,
        pay: async (amount: number) => { calls.push(amount); return s.silverLedger.spendSilver(amount); },
        text: cityScoutTextOf({ tr: (_key, zhTW) => zhTW, locale: () => 'zh-TW' }, {}),
    };
}

function tierCost(level: number): number {
    return listIntelTiers()[level - 1].cost;
}

function setSilver(s: GameSession, n: number): void {
    const L = s.silverLedger;
    const cur = L.silverBalance();
    if (cur > 0) L.spendSilver(cur);
    if (n > 0) L.creditSilver(n);
}

async function startSession(): Promise<GameSession> {
    const s = makeSession(new MemoryStorageAdapter());
    s.configureFamily(familyJson);
    s.startNewGame(5);
    return s;
}

/** 別家的城（不是玩家的）與城主勢力（城主表，與畫面一致；滅亡的諸侯不算） */
function cityOwnersOf(s: GameSession): Array<{ cityId: string; nationId: string }> {
    const fallen = new Set(s.rivals.nations.filter((n) => n.fallen).map((n) => n.id));
    const owners = worldTableView(s.playerHallMapSeat, fallen)?.cityOwner ?? {};
    const mine = (s as unknown as { _playerCityList: () => string[] })._playerCityList();
    const catalog = cityTributeCatalog(s.cityTributeHome());
    return Object.entries(owners)
        .filter(([cityId, nationId]) => catalog.has(cityId) && !mine.includes(cityId) && nationId !== 'player' && s.rivals.nations.some((n) => n.id === nationId && !n.fallen))
        .map(([cityId, nationId]) => ({ cityId, nationId }));
}

/** 兩座同一國的城（測同國同季的情報規則） */
function sameNationPair(owned: Array<{ cityId: string; nationId: string }>): [{ cityId: string; nationId: string }, { cityId: string; nationId: string }] | null {
    for (const a of owned) {
        const b = owned.find((o) => o.nationId === a.nationId && o.cityId !== a.cityId);
        if (b) return [a, b];
    }
    return null;
}

/** 讓諸侯滅亡（城主表就不把它的城算給它：無主） */
function markFallen(s: GameSession, nationId: string): void {
    const nations = (s as unknown as { _rivals: { nations: Array<{ id: string; fallen?: boolean }> } })._rivals.nations;
    const n = nations.find((x) => x.id === nationId);
    assert.isTrue(!!n, '城主勢力在名冊');
    if (n) n.fallen = true;
}

/** 與情報購買同一套 buyIntel（不扣款）的報告，用來比對打探記下的情報 */
function intelReportOf(s: GameSession, nationId: string, tierId: string): IntelReport | null {
    const r = buyIntel({
        nationId, tierId, wallet: { spend: () => true }, nextSeason: s.nextSeasonIndex, nations: s.rivals.nations, save: s.worldStageSave, raiders: s.previewLordRaiders(),
    });
    return r.ok ? r.report : null;
}

const roundTrip = (v: unknown) => validatePlayerSaveSnapshot(JSON.parse(JSON.stringify(v)));

export function createCityScoutTierSuite(): TestSuite {
    const suite = new TestSuite('CityScoutTier (打探三檔：城＋城主情報)');

    suite.test('每檔各扣一次檔位價、各記一次；三檔價 25／60／120', async () => {
        await withFlag(true, async () => {
            const s = await startSession();
            const owned = cityOwnersOf(s);
            const seenNations = new Set<string>();
            const byNation = owned.filter((o) => (seenNations.has(o.nationId) ? false : seenNations.add(o.nationId)));
            assert.isTrue(byNation.length >= 3, '至少三個不同城主勢力的城（同國會因持有情報而折價，另見價格三例）');
            setSilver(s, 500);
            for (const level of [1, 2, 3]) {
                const { cityId } = byNation[level - 1];
                const calls: number[] = [];
                const r = await purchaseCityScout(scoutPort(s, calls), cityId, level) as { ok: boolean; level: number; count: number };
                assert.isTrue(r.ok && r.level === level && r.count === 1, `檔位 ${level} 成功，第 1 次`);
                assert.equals(JSON.stringify([tierCost(level)]), JSON.stringify(calls), `檔位 ${level}：只扣一次檔位價`);
                assert.equals(1, s.cityScoutCount(cityId), `檔位 ${level}：次數 +1`);
            }
            assert.equals(500 - 25 - 60 - 120, s.silverLedger.silverBalance(), '三檔共扣 205 銀');
        });
    });

    suite.test('每檔的城主情報＝ buyIntel 同一國、同一檔的結果（同季固定，不洗新結果）', async () => {
        await withFlag(true, async () => {
            for (const level of [1, 2, 3]) {
                const s = await startSession();
                const { cityId, nationId } = cityOwnersOf(s)[0];
                setSilver(s, 300);
                const r = await purchaseCityScout(scoutPort(s, []), cityId, level) as { ok: boolean };
                assert.isTrue(r.ok, `檔位 ${level} 成功`);
                const tier = listIntelTiers()[level - 1];
                const memo = s.intelMemo.get(`${s.nextSeasonIndex}|${nationId}`);
                assert.isTrue(!!memo, `檔位 ${level}：記下城主勢力的情報`);
                assert.equals(tier.id, memo?.tierId ?? '', `檔位 ${level}：記錄的檔位`);
                assert.equals(JSON.stringify(intelReportOf(s, nationId, tier.id)), JSON.stringify(memo?.report), `檔位 ${level}：與 buyIntel 同一份報告`);
                assert.isTrue((memo?.lines.length ?? 0) > 0, `檔位 ${level}：有可讀的文字行`);
                assert.equals('full', s.cityScreen.cityStatusView(cityId)?.detail ?? '', `檔位 ${level}：城的詳細數值照給`);
            }
        });
    });

    suite.test('同國已有同檔或更高：情報不重買、不降級（價格仍是該檔價，情報部分不另收）', async () => {
        await withFlag(true, async () => {
            const s = await startSession();
            const pair = sameNationPair(cityOwnersOf(s));
            assert.isTrue(pair !== null, '有兩座同一國的城');
            if (!pair) return;
            const [a, b] = pair;
            setSilver(s, 500);
            assert.isTrue((await purchaseCityScout(scoutPort(s, []), a.cityId, 3) as { ok: boolean }).ok, '先買 3 檔（spy）');
            const key = `${s.nextSeasonIndex}|${a.nationId}`;
            const before = JSON.stringify(s.intelMemo.get(key));
            const calls: number[] = [];
            const r = await purchaseCityScout(scoutPort(s, calls), b.cityId, 1) as { ok: boolean };
            assert.isTrue(r.ok, '同國 1 檔仍可打探這座城');
            assert.equals(JSON.stringify([tierCost(1)]), JSON.stringify(calls), '只扣 1 檔價，不因情報再加');
            assert.equals(before, JSON.stringify(s.intelMemo.get(key)), '情報記錄不降級（仍是 3 檔）');
        });
    });

    suite.test('較低檔已買、再買較高檔：記錄換成較高檔，扣該檔價一次', async () => {
        await withFlag(true, async () => {
            const s = await startSession();
            const pair = sameNationPair(cityOwnersOf(s));
            assert.isTrue(pair !== null, '有兩座同一國的城');
            if (!pair) return;
            const [a, b] = pair;
            setSilver(s, 500);
            await purchaseCityScout(scoutPort(s, []), a.cityId, 1);
            const calls: number[] = [];
            const r = await purchaseCityScout(scoutPort(s, calls), b.cityId, 3) as { ok: boolean };
            assert.isTrue(r.ok, '較高檔打探成功');
            assert.equals(JSON.stringify([tierCost(3) - tierCost(1)]), JSON.stringify(calls), '已持 1 檔（25），扣 3 檔價差額 95 一次');
            assert.equals(listIntelTiers()[2].id, s.intelMemo.get(`${s.nextSeasonIndex}|${a.nationId}`)?.tierId ?? '', '記錄換成 3 檔');
        });
    });

    suite.test('無主之城（城主已滅亡）：60／120 回 city.scout.level 且不扣不記；1 檔可打探，只看城、沒有城主情報', async () => {
        await withFlag(true, async () => {
            const s = await startSession();
            const { cityId, nationId } = cityOwnersOf(s)[0];
            markFallen(s, nationId);
            setSilver(s, 300);
            for (const level of [2, 3]) {
                const calls: number[] = [];
                assert.equals('city.scout.level', (await purchaseCityScout(scoutPort(s, calls), cityId, level) as { reasonKey: string }).reasonKey, `無主城 ${level} 檔：city.scout.level`);
                assert.equals(0, calls.length, `無主城 ${level} 檔：不扣錢`);
                assert.equals(0, s.cityScoutCount(cityId), `無主城 ${level} 檔：不記次數`);
            }
            assert.equals(300, s.silverLedger.silverBalance(), '60／120 都沒扣');
            assert.equals(0, s.intelMemo.size, '無主城沒有城主情報');
            const calls: number[] = [];
            const r = await purchaseCityScout(scoutPort(s, calls), cityId, 1) as { ok: boolean; count: number };
            assert.isTrue(r.ok && r.count === 1, '無主城 1 檔可打探');
            assert.equals(JSON.stringify([tierCost(1)]), JSON.stringify(calls), '無主城 1 檔扣 25');
            assert.equals(0, s.intelMemo.size, '無主城 1 檔：仍沒有城主情報');
            assert.equals('full', s.cityScreen.cityStatusView(cityId)?.detail ?? '', '無主城 1 檔：城的詳細數值照給');
        });
    });

    suite.test('銀兩不足：不扣、不記次數、不記情報', async () => {
        await withFlag(true, async () => {
            const s = await startSession();
            const { cityId } = cityOwnersOf(s)[0];
            setSilver(s, 50);
            const calls: number[] = [];
            assert.equals('no_silver', (await purchaseCityScout(scoutPort(s, calls), cityId, 2) as { reasonKey: string }).reasonKey, '2 檔 60 銀，只有 50：no_silver');
            assert.equals(0, s.cityScoutCount(cityId), '不記次數');
            assert.equals(0, s.intelMemo.size, '不記情報');
            assert.equals(50, s.silverLedger.silverBalance(), '不扣錢');
            assert.equals(JSON.stringify([tierCost(2)]), JSON.stringify(calls), '只試扣一次（被拒）');
        });
    });

    suite.test('每城每季 3 次：第 4 次回 city.scout.limit，不扣不記；檔位 4 以上、非整數回 city.scout.level', async () => {
        await withFlag(true, async () => {
            const s = await startSession();
            const { cityId, nationId } = cityOwnersOf(s)[0];
            setSilver(s, 500);
            for (const level of [1, 2, 3]) assert.isTrue((await purchaseCityScout(scoutPort(s, []), cityId, level) as { ok: boolean }).ok, `第 ${level} 次成功`);
            const calls: number[] = [];
            const before = s.silverLedger.silverBalance();
            assert.equals('city.scout.limit', (await purchaseCityScout(scoutPort(s, calls), cityId, 3) as { reasonKey: string }).reasonKey, '第 4 次：已達上限');
            assert.equals(0, calls.length, '第 4 次不扣錢');
            assert.equals(before, s.silverLedger.silverBalance(), '第 4 次餘額不變');
            assert.equals(3, s.cityScoutCount(cityId), '次數停在 3');
            assert.equals(listIntelTiers()[2].id, s.intelMemo.get(`${s.nextSeasonIndex}|${nationId}`)?.tierId ?? '', '情報停在最高檔');
            const other = cityOwnersOf(s).find((o) => o.cityId !== cityId)!;
            for (const level of [0, 4, 1.5]) {
                const c: number[] = [];
                assert.equals('city.scout.level', (await purchaseCityScout(scoutPort(s, c), other.cityId, level) as { reasonKey: string }).reasonKey, `檔位 ${level}：city.scout.level`);
                assert.equals(0, c.length, `檔位 ${level}：不扣`);
            }
        });
    });

    suite.test('存檔往返：次數與城主情報都保留（同一欄位，不新增欄位）', async () => {
        await withFlag(true, async () => {
            const s = await startSession();
            const { cityId, nationId } = cityOwnersOf(s)[0];
            setSilver(s, 300);
            await purchaseCityScout(scoutPort(s, []), cityId, 2);
            await purchaseCityScout(scoutPort(s, []), cityId, 3);
            const saved = roundTrip(s.createSnapshot(new Date(0)));
            const again = makeSession(new MemoryStorageAdapter());
            await again.applySnapshot(saved);
            assert.equals(2, again.cityScoutCount(cityId), '次數保留');
            const key = `${again.nextSeasonIndex}|${nationId}`;
            assert.equals(JSON.stringify(s.intelMemo.get(key)), JSON.stringify(again.intelMemo.get(key)), '城主情報保留');
            const sess = again as unknown as { _saveExtra: { cityExtra?: CityExtra } };
            sess._saveExtra = { ...sess._saveExtra, cityExtra: clearScouts(sess._saveExtra.cityExtra ?? {}) };
            assert.equals(0, again.cityScoutCount(cityId), '換季次數歸 0');
            assert.isTrue(again.intelMemo.has(key), '換季只歸零次數，城主情報不由 clearScouts 清');
        });
    });

    suite.test('價格三例（同季同國）：沒持有 25／60／120；持有 25 再買 60 → 35；持有 60 或 120 再買 60 或 25 → 25', async () => {
        await withFlag(true, async () => {
            const fresh = async () => { const s = await startSession(); setSilver(s, 500); return s; };
            for (const level of [1, 2, 3]) {
                const s = await fresh();
                const { cityId } = cityOwnersOf(s)[0];
                assert.equals(tierCost(level), (s.cityScoutPrice(cityId, level) as { amount: number }).amount, `沒持有：${level} 檔 ${tierCost(level)}`);
            }
            const s1 = await fresh();
            const pair1 = sameNationPair(cityOwnersOf(s1));
            assert.isTrue(pair1 !== null, '有兩座同一國的城');
            if (!pair1) return;
            await purchaseCityScout(scoutPort(s1, []), pair1[0].cityId, 1);
            assert.equals(35, (s1.cityScoutPrice(pair1[1].cityId, 2) as { amount: number }).amount, '持有 25 再買 60：35');
            for (const held of [2, 3]) {
                for (const want of [2, 1]) {
                    const s = await fresh();
                    const pair = sameNationPair(cityOwnersOf(s));
                    if (!pair) { assert.isTrue(false, '有兩座同一國的城'); return; }
                    await purchaseCityScout(scoutPort(s, []), pair[0].cityId, held);
                    assert.equals(25, (s.cityScoutPrice(pair[1].cityId, want) as { amount: number }).amount, `持有 ${held} 檔再買 ${want} 檔：25`);
                }
            }
        });
    });

    suite.test('同國另一座城拿到同一個持有價；顯示價＝實際扣款額', async () => {
        await withFlag(true, async () => {
            const s = await startSession();
            const pair = sameNationPair(cityOwnersOf(s));
            assert.isTrue(pair !== null, '有兩座同一國的城');
            if (!pair) return;
            const [a, b] = pair;
            setSilver(s, 500);
            await purchaseCityScout(scoutPort(s, []), a.cityId, 2);
            const balanceBefore = s.silverLedger.silverBalance();
            const shown = s.cityScoutPrice(b.cityId, 3) as { ok: boolean; amount: number };
            assert.equals(balanceBefore, s.silverLedger.silverBalance(), '查價本身不扣錢');
            assert.isTrue(shown.ok && shown.amount === tierCost(3) - tierCost(2), '同國另一城 3 檔：120 − 60 = 60');
            const calls: number[] = [];
            await purchaseCityScout(scoutPort(s, calls), b.cityId, 3);
            assert.equals(JSON.stringify([shown.amount]), JSON.stringify(calls), '顯示價與扣款額相同');
        });
    });

    return suite;
}
