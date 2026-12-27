/**
 * SpouseWar.test.ts — 配偶 SP1 移籍／SP2 母國牽掛（PROG-2-9592）
 *
 * SP1：他國仕官的女性武將結緣成婚＝自動辭官（原屬國名冊移除）、入我方名冊可出征、記母國。
 * SP2：與配偶母國開戰＝心情 −30（換算成心智事件）、忠誠 −20、該場不可出征對抗母國；戰後解除；冪等。
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { assert, TestSuite } from './TestRunner';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import { createLocalApi } from '../assets/scripts/core/api/localserver/createLocalApi';
import { GameSession, HOME_WAR_SORTIE_BLOCK, InMemoryRosterStore, type HomeWarSortieBlock } from '../assets/scripts/core/managers/GameSession';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { isApiFail } from '../assets/scripts/shared/api/ApiProtocol';
import startOwners from '../assets/resources/data/world-city-start-owner.v1.json';
import { backfillWorldCities } from '../assets/scripts/core/world/WorldLordSeason';
import { setSavedWorldCities } from '../assets/scripts/core/world/CityStartOwners';
import lordRules from '../assets/resources/data/lord-brain.v1.json';

const ROOT = join(__dirname, '..');
const generals = JSON.parse(readFileSync(join(ROOT, 'assets/resources/data/generals.json'), 'utf8')) as GeneralConfig[];
const readJson = (name: string): Record<string, unknown> => JSON.parse(readFileSync(join(ROOT, `assets/resources/data/${name}.json`), 'utf8')) as Record<string, unknown>;

type RivalsHolder = { _rivals: { nations: Array<{ id: string; relation: number; officerRoster?: { officers: Array<{ generalId: string }>; tallies: unknown[] } }> } };

async function newBundle() {
    const session = new GameSession(5);
    session.setRosterStore(new InMemoryRosterStore());
    session.setSaveService(new PlayerSaveService(new MemoryStorageAdapter()));
    session.setAutoSave(false);
    session.setRandomSource(() => 0.5);
    session.setGeneralTemplates(generals);
    session.configureFamily({ ...readJson('family-config'), spouseCapByHallLevel: { '1': 4, '2': 4, '3': 4, '4': 4, '5': 4 } });
    session.configureOccupancyMatrix(readJson('occupancy-matrix'));
    await session.startNewGameWithStarters(5, generals, {});
    const bundle = createLocalApi(new PlayerSaveService(new MemoryStorageAdapter()), { now: () => 1_000 });
    bundle.setFamilyHost(session.spouseHost);
    let seq = 0;
    const cmd = <T>(args: Record<string, unknown>) => bundle.api.cmd<T>('family.enrollSpouse', args, { idemKey: `w:${seq++}` });
    const holder = session as unknown as RivalsHolder;
    const setRelation = (nationId: string, relation: number): void => {
        holder._rivals = { nations: holder._rivals.nations.map((n) => (n.id === nationId ? { ...n, relation } : n)) };
    };
    return { session, cmd, holder, setRelation };
}

/**
 * 大地圖打開、諸侯真的對玩家宣戰的一局。條件走真流程：交情 −30（得罪）、各家只剩一座城、一季一季推進。
 * 沒有來攻節奏的基底，決策層看不到玩家交情（playerRelation 固定 0），規則全開時永遠不宣戰；
 * 只有那種情況才退而關掉 needJustCause，讓宣戰仍出自決策層。
 */
async function withLordWar(run: (ctx: {
    session: GameSession; storage: MemoryStorageAdapter; spouse: string; nationId: string; warId: string;
    loyalty: () => number | undefined; blocked: () => boolean; tick: () => void;
}) => Promise<void>, mode?: HomeWarSortieBlock): Promise<void> {
    const flag = startOwners as unknown as { worldTableOn: boolean };
    const war = lordRules.war as { needJustCause: boolean };
    const before = [flag.worldTableOn, war.needJustCause] as const;
    flag.worldTableOn = true;
    try {
        const { session, holder } = await newBundle();
        const storage = new MemoryStorageAdapter();
        session.setSaveService(new PlayerSaveService(storage));
        const inner = session as unknown as {
            _rivals: unknown; _tickWorldLords(w: unknown): unknown; _clock: { advanceSeason(): unknown };
            _roster: { replaceAll(r: unknown): void };
        };
        const tick = (): void => { inner._clock.advanceSeason(); inner._rivals = inner._tickWorldLords(session.rivals); };
        const attack = () => session.peekLordWorldWars().find((w) => w.defenderId === 'player' && w.outcome === undefined);
        const cap = 99;
        session.configureFamily({ ...readJson('family-config'), spouseCapByHallLevel: { '1': cap, '2': cap, '3': cap, '4': cap, '5': cap } });
        if (mode) session.homeWarSortieBlock = mode;
        // 每家各配一位聯姻配偶：不管決策層是誰先打過來都驗得到
        for (const n of holder._rivals.nations) { holder._rivals = { nations: holder._rivals.nations.map((x) => (x.id === n.id ? { ...x, relation: 50 } : x)) }; session.enrollDiplomaticSpouse(n.id); }
        inner._roster.replaceAll(session.roster.map((g) => (session.isSpouse(g.id) ? { ...g, loyaltyState: { value: 80, isLocked: false, sourceType: 'Mercenary' as const } } : g)));
        // 各家只留一座城、其餘歸玩家：諸侯能打的多半就是玩家
        const cities = backfillWorldCities(session.playerHallMapSeat, (session.rivals as { nations: never[] }).nations);
        const kept = new Set<string>();
        for (const [id, c] of Object.entries(cities)) {
            if (kept.has(c.ownerId)) cities[id] = { ownerId: 'player', garrison: 0 };
            kept.add(c.ownerId);
        }
        (session as unknown as { _worldSave: unknown })._worldSave = { worldCities: cities };
        holder._rivals = { nations: holder._rivals.nations.map((n) => ({ ...n, relation: -30 })) };
        const tryDeclare = (): void => { for (let i = 0; i < 40 && !attack(); i++) tick(); };
        tryDeclare();
        if (!attack()) {
            war.needJustCause = false;
            tryDeclare();
        }
        const found = attack();
        assert.isTrue(!!found, '前提：諸侯對玩家宣戰');
        const nationId = found!.attackerId;
        const spouse = session.roster.find((g) => session.isSpouse(g.id) && session.spouseHomeNation(g.id) === nationId)!.id;
        await run({
            session, storage, spouse, nationId, warId: found!.warId, tick,
            loyalty: () => session.roster.find((g) => g.id === spouse)?.loyaltyState?.value,
            blocked: () => !session.getSortieGenerals().some((g) => g.id === spouse),
        });
    } finally {
        flag.worldTableOn = before[0];
        war.needJustCause = before[1];
        setSavedWorldCities(null); // 全域城主表還原，免得污染後面的套件
    }
}

export function createSpouseWarSuite(): TestSuite {
    const suite = new TestSuite('SpouseWar (配偶 SP1 移籍／SP2 母國牽掛 PROG-2-9592)');

    suite.test('SP1：他國仕官女將好感達標成婚→自動辭官移籍、記母國、可出征；男性或君主不行', async () => {
        const { session, cmd, holder } = await newBundle();
        const girl = generals.find((g) => g.id === 'diao-chan') as GeneralConfig;
        assert.isFalse(session.roster.some((g) => g.id === girl.id), '前提：她還不在我方名冊');
        const male = generals.find((g) => g.gender === '男') as GeneralConfig;
        holder._rivals = { nations: holder._rivals.nations.map((n) => (n.id === 'wei'
            ? { ...n, officerRoster: { officers: [{ generalId: girl.id }, { generalId: male.id }], tallies: [] } } : n)) };
        session.giftFemale(girl.id, 100);
        const maleTry = await cmd({ source: 'bond', generalId: male.id });
        assert.isTrue(isApiFail(maleTry) && maleTry.errorCode === 'E364', '他國男性不能納為配偶');
        const ok = await cmd<{ generalId: string; created: boolean }>({ source: 'bond', generalId: girl.id });
        assert.isTrue(!isApiFail(ok) && ok.result.created && session.isSpouse(girl.id));
        const nation = holder._rivals.nations.find((n) => n.id === 'wei');
        assert.isFalse(!!nation?.officerRoster?.officers.some((o) => o.generalId === girl.id), '自動辭官：原屬國名冊移除');
        assert.equals('wei', session.spouseHomeNation(girl.id));
        assert.isTrue(session.getDeployableGenerals().some((g) => g.id === girl.id), '移籍後可出征');
    });

    suite.test('SP1：他國君主不能被結緣娶走；好感不足仍 E365', async () => {
        const { session, cmd, holder } = await newBundle();
        const girl = generals.find((g) => g.id === 'diao-chan') as GeneralConfig;
        holder._rivals = { nations: holder._rivals.nations.map((n) => (n.id === 'wei'
            ? { ...n, officerRoster: { officers: [{ generalId: girl.id }], tallies: [] } } : n)) };
        const low = await cmd({ source: 'bond', generalId: girl.id });
        assert.isTrue(isApiFail(low) && low.errorCode === 'E365');
        (session as unknown as { _rivalRulerIds: Record<string, string> })._rivalRulerIds = { wei: girl.id };
        session.giftFemale(girl.id, 100);
        const ruler = await cmd({ source: 'bond', generalId: girl.id });
        assert.isTrue(isApiFail(ruler) && ruler.errorCode === 'E364');
    });

    suite.test('SP2：與母國開戰→心情下降、忠誠 −20、該場不可出征；其他國不受影響；冪等；戰後解除', async () => {
        const { session, cmd, setRelation } = await newBundle();
        setRelation('shu', 50);
        const ok = await cmd<{ generalId: string; created: boolean }>({ source: 'diplomatic', nationId: 'shu' });
        const id = (ok as { result: { generalId: string } }).result.generalId;
        const roster = session.roster.map((g) => (g.id === id ? { ...g, loyaltyState: { value: 80, isLocked: false, sourceType: 'Mercenary' as const } } : g));
        (session as unknown as { _roster: { replaceAll(r: unknown): void } })._roster.replaceAll(roster);
        assert.equals('shu', session.spouseHomeNation(id));
        assert.isTrue(session.getDeployableGenerals().some((g) => g.id === id));
        assert.equals(0, session.beginHomeWar('wu').length, '對別國開戰不影響');
        assert.equals('NORMAL', session.mind.moodOf(id, {}));
        const hit = session.beginHomeWar('shu');
        assert.equals(id, hit.join(','));
        assert.equals('LOW', session.mind.moodOf(id, { season: (session as unknown as { _clock: { state: { totalSeasonsElapsed: number } } })._clock.state.totalSeasonsElapsed }), '心情 −30 → 低落');
        assert.equals(60, session.roster.find((g) => g.id === id)?.loyaltyState?.value, '忠誠 80 − 20');
        assert.isFalse(session.getDeployableGenerals().some((g) => g.id === id), '對母國這場不可出征');
        assert.isFalse(session.rivalBattleSquad().length === 0, '其他武將仍可迎戰');
        assert.equals(0, session.beginHomeWar('shu').length, '同一場戰役重複呼叫冪等');
        assert.equals(60, session.roster.find((g) => g.id === id)?.loyaltyState?.value, '不重複扣');
        session.endHomeWar('shu');
        assert.isTrue(session.getDeployableGenerals().some((g) => g.id === id), '戰後解除，可再出征');
        assert.equals(60, session.roster.find((g) => g.id === id)?.loyaltyState?.value, '忠誠不回復');
    });

    suite.test('SP2：忠誠鎖定者不扣忠誠，但仍受心情與出征限制', async () => {
        const { session, cmd, setRelation } = await newBundle();
        setRelation('shu', 50);
        const ok = await cmd<{ generalId: string; created: boolean }>({ source: 'diplomatic', nationId: 'shu' });
        const id = (ok as { result: { generalId: string } }).result.generalId;
        const roster = session.roster.map((g) => (g.id === id ? { ...g, loyaltyState: { value: 100, isLocked: true, sourceType: 'Mercenary' as const } } : g));
        (session as unknown as { _roster: { replaceAll(r: unknown): void } })._roster.replaceAll(roster);
        session.beginHomeWar('shu');
        assert.equals(100, session.roster.find((g) => g.id === id)?.loyaltyState?.value);
        assert.isFalse(session.getDeployableGenerals().some((g) => g.id === id));
    });

    suite.test('SP2 漏洞：宣戰後沒出征就議和（atWar 解除）或該國覆滅，配偶的 homeWar 占用自動解除', async () => {
        const { session, cmd, holder, setRelation } = await newBundle();
        setRelation('shu', 50);
        const ok = await cmd<{ generalId: string; created: boolean }>({ source: 'diplomatic', nationId: 'shu' });
        const id = (ok as { result: { generalId: string } }).result.generalId;
        const setWar = async (atWar: boolean, fallen = false): Promise<void> => {
            await session.setRivals({ nations: holder._rivals.nations.map((n) => (n.id === 'shu' ? { ...n, atWar, ...(fallen ? { fallen: true } : {}) } : n)) } as never);
        };
        const deployable = (): boolean => session.getDeployableGenerals().some((g) => g.id === id);
        session.beginHomeWar('shu');
        await setWar(true);
        assert.isFalse(deployable(), '交戰中仍被母國占用擋住');
        await setWar(false);
        assert.isTrue(deployable(), '議和後占用解除，可再出征');
        session.beginHomeWar('shu');
        assert.isFalse(deployable(), '重新開戰可再占（冪等鍵已釋放）');
        await setWar(false, true);
        assert.isTrue(deployable(), '該國覆滅也解除');
    });

    for (const mode of [undefined, 'war', 'none'] as const) {
        const label = mode ?? 'season（預設常數）';
        suite.test(`天下戰事 ${label}：扣一次；宣戰季、之後各季、守城戰當場的出征限制；重開與收兵`, async () => {
            await withLordWar(async ({ session, storage, spouse, nationId, warId, loyalty, blocked, tick }) => {
                const atDeclare = mode !== 'none';
                const later = mode === 'war';
                const inDefense = mode !== 'none';
                assert.equals(atDeclare, blocked(), '宣戰當季');
                assert.equals(60, loyalty());
                assert.equals('LOW', session.mind.moodOf(spouse, { season: session.gameTime.totalSeasonsElapsed }));
                assert.equals(0, session.beginHomeWar(nationId).length, '同一戰事不重扣');
                session.endHomeWar(nationId);
                await session.setRivals(session.rivals);
                assert.equals(atDeclare, blocked(), '舊路徑收尾與外交改寫不影響');
                const reload = async (): Promise<boolean> => {
                    await session.save();
                    const { session: again } = await newBundle();
                    if (mode) again.homeWarSortieBlock = mode;
                    again.setSaveService(new PlayerSaveService(storage));
                    await again.load();
                    assert.equals(60, again.roster.find((g) => g.id === spouse)?.loyaltyState?.value, '重開不重扣');
                    return !again.getSortieGenerals().some((g) => g.id === spouse);
                };
                assert.equals(atDeclare, await reload(), '宣戰當季重開');
                tick();
                assert.isTrue(session.peekLordWorldWar(warId)?.outcome === undefined, '前提：戰事延續到下一季');
                assert.equals(later, blocked(), '下一季');
                assert.equals(later, await reload(), '下一季重開');
                session.setLordDefenseSortie(warId);
                assert.equals(inDefense, blocked(), '守城戰當場');
                session.setLordDefenseSortie(null);
                assert.equals(later, blocked(), '取消編制後');
                // 之後因別的事仍 atWar：占用留著也照開關放行，不重扣
                await session.setRivals({ nations: session.rivals.nations.map((n) => (n.id === nationId ? { ...n, atWar: true } : n)) });
                for (let i = 0; i < 8 && session.peekLordWorldWar(warId)?.outcome === undefined; i++) tick();
                assert.equals('withdrawn', session.peekLordWorldWar(warId)?.outcome);
                const another = session.peekLordWorldWars().some((w) => w.outcome === undefined && w.defenderId === 'player' && w.attackerId === nationId);
                if (!another) assert.equals(later, blocked(), '收兵後（仍 atWar）');
                await session.setRivals({ nations: session.rivals.nations.map((n) => (n.id === nationId ? { ...n, atWar: false } : n)) });
                if (!another) assert.isFalse(blocked(), '收兵且議和後解除');
                assert.equals(60, loyalty(), '跨季不重扣');
            }, mode);
        });
    }

    suite.test('天下戰事：守城戰結算後解除、重複結算不再扣', async () => {
        await withLordWar(async ({ session, warId, loyalty, blocked }) => {
            session.setLordDefenseSortie(warId);
            assert.isTrue(blocked());
            session.recordLordWorldDefense(warId, true, 0, 0, true);
            assert.isFalse(blocked(), '戰事解決後解除');
            assert.equals(0, session.recordLordWorldDefense(warId, false, 0, 0, true).length);
            assert.equals(60, loyalty(), '忠誠不回復也不重扣');
        });
    });

    suite.test('開關：預設 season；舊路（沒有天下戰事）三個值都照舊擋到戰後', async () => {
        assert.equals('season', HOME_WAR_SORTIE_BLOCK);
        for (const mode of ['season', 'war', 'none'] as const) {
            const { session, cmd, setRelation } = await newBundle();
            session.homeWarSortieBlock = mode;
            setRelation('shu', 50);
            const ok = await cmd<{ generalId: string }>({ source: 'diplomatic', nationId: 'shu' });
            const id = (ok as { result: { generalId: string } }).result.generalId;
            session.beginHomeWar('shu');
            assert.isFalse(session.getDeployableGenerals().some((g) => g.id === id), mode);
            session.endHomeWar('shu');
            assert.isTrue(session.getDeployableGenerals().some((g) => g.id === id), mode);
        }
    });

    return suite;
}
