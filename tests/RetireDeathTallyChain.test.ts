/**
 * RetireDeathTallyChain — 出征戰績 → 退役 → 壽命耗盡死亡 → 虎符產出 的一條龍（QA 線整合）
 *
 * 缺口：各段單元測試分開驗戰績累計、退役、陣亡產卡；這裡確認戰績真的流進陣亡虎符的品質與兵種，
 * 退役不產卡，死亡只產一張，存檔往返不遺失。
 */
import { setV66Switch } from '../assets/scripts/core/systems/V66Switches';
import { assert, TestSuite } from './TestRunner';
import { GAME_SESSION_EVENTS, GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { LegacyService } from '../assets/scripts/core/services/LegacyService';
import { PlayerSaveService, normalizeTallyCardsMap } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';

function general(id: string, age: number, extra: Record<string, unknown> = {}): GeneralConfig {
    return {
        id, name: id, faction: 'shu', gender: '男', age, hp: 1000,
        vitality: 100, maxVitality: 100,
        str: 80, int: 60, lea: 70, pol: 50, cha: 60, luk: 40,
        ...extra,
    } as unknown as GeneralConfig;
}

function createSession(adapter: MemoryStorageAdapter, roster: GeneralConfig[]): GameSession {
    const session = new GameSession();
    session.setRosterStore(new InMemoryRosterStore(roster));
    session.setSaveService(new PlayerSaveService(adapter));
    session.setLifecycle(new LegacyService(adapter));
    session.startNewGame(20261014);
    session.setRandomSource(() => 0.99);
    return session;
}

const canonical = (value: unknown): string => JSON.stringify(value);

export function createRetireDeathTallyChainSuite(): TestSuite {
    const suite = new TestSuite('RetireDeathTallyChain (出征→退役→死亡→虎符 一條龍)');

    suite.test('退役收回身上虎符並提示一句；舊存檔已退役仍持符者讀檔收回、只提示一次', async () => {
        setV66Switch('tallyReclaim', true);
        try {
            const adapter = new MemoryStorageAdapter();
            const a = createSession(adapter, [general('vet', 70, { isHistorical: true, maxLifespan: 90 }), general('old', 70, { isHistorical: true, maxLifespan: 90 })]);
            const card = (uid: string) => ({ uid, templateId: uid, quality: 'R', stars: 1, troopType: 'cavalry', source: 'reward', sourceGeneralUid: 'x' }) as never;
            await a.registerTallyCards([card('t1'), card('t2')]);
            await a.equipTally('t1', 'vet');

            await a.retireGeneral('vet');
            assert.equals(null, a.tallyOf('vet'), '退役後虎符不留在身上');
            assert.equals(null, a.tallyHoldings['t1'], '回到倉庫');
            assert.equals('vet退役，虎符已收回倉庫。', a.consumeTallyNotices().join('|'));

            // 舊存檔：已退役的人名下還掛著虎符
            await a.retireGeneral('old');
            a.consumeTallyNotices();
            // 現在裝不上了，直接擺出舊資料再存檔
            (a as unknown as { _tallyHoldings: { holders: Record<string, string | null> } })._tallyHoldings = { holders: { ...a.tallyHoldings, t2: 'old' } };
            await a.save();
            const b = createSession(adapter, []);
            assert.isTrue(await b.load());
            assert.equals(null, b.tallyOf('old'));
            assert.equals('old退役，虎符已收回倉庫。', b.takeTallyReclaimNotices().join('|'));
            // 讀檔當下不自動存檔：玩家下一次正常存檔才寫回，之後不再提示
            const early = createSession(adapter, []);
            assert.isTrue(await early.load());
            assert.equals(1, early.takeTallyReclaimNotices().length, '還沒存檔，檔案沒被改動');
            await b.save();
            const c = createSession(adapter, []);
            assert.isTrue(await c.load());
            assert.equals(null, c.tallyHoldings['t2']);
            assert.equals(0, c.takeTallyReclaimNotices().length, '第二次讀檔不再提示');
        } finally { setV66Switch('tallyReclaim', null); }
    });

    suite.test('戰績累計進陣亡虎符的品質與兵種；武職退役產一張退役虎符；死亡只產一張陣亡虎符；存檔往返不遺失', async () => {
        const adapter = new MemoryStorageAdapter();
        const roster = [
            // 剩 3 個月壽命：之後結緣扣 6 個月即死亡
            general('hero', 59.75, { isHistorical: true, maxLifespan: 60, troopAptitude: { CAVALRY: 'S', INFANTRY: 'B' } }),
            general('vet', 70, { isHistorical: true, maxLifespan: 90, primaryClass: 'Warrior' }),
        ];
        const a = createSession(adapter, roster);

        // 出征：三場勝利，每場擊殺 10
        for (let i = 0; i < 3; i += 1) {
            await a.recordBattle(['hero'], 'player-win', {
                performance: { hero: { kills: 10, damageDealt: 0, damageTaken: 0, healingDone: 0 } },
            });
        }
        const record = (a.roster.find((g) => g.id === 'hero') as { battleRecord?: { wins: number; kills?: number } }).battleRecord;
        assert.equals(3, record?.wins ?? -1);
        assert.equals(30, record?.kills ?? -1);

        // 武職退役：不產虎符（規格 Q61=C，PROG-2-1020）
        await a.retireGeneral('vet');
        assert.equals(0, Object.values(a.tallyCards).length, '退役不發虎符');

        // 死亡 → 季結產卡（退役的 vet 不會再走陣亡產卡）
        const spent = a.spendLifespan('hero', 'breeding');
        assert.isTrue(spent?.events.some((e) => e.type === 'died') ?? false, '壽命不足應死亡');
        await a.advanceSeason();
        const cards = Object.values(a.tallyCards).filter((c) => c.source === 'death');
        assert.equals(1, cards.length, '死亡只產一張陣亡虎符');
        const card = cards[0];
        assert.equals('hero', card.sourceGeneralUid);
        assert.equals('death', card.source);
        assert.equals('SSR', card.quality, '3 勝 30 殺 → 戰績分封頂 100，主分數 70 → SSR');
        assert.equals('cavalry', card.troopType ?? '', '主兵種由適性推出');
        assert.isTrue(a.tallyHoldings[card.uid] === null, '陣亡虎符由君主持有');

        // 再過一季不重複產卡
        await a.advanceSeason();
        assert.equals(1, Object.values(a.tallyCards).filter((c) => c.source === 'death').length);

        // 存檔往返
        const b = new GameSession();
        b.setRosterStore(new InMemoryRosterStore([]));
        b.setSaveService(new PlayerSaveService(adapter));
        assert.isTrue(await b.load());
        assert.equals(canonical(normalizeTallyCardsMap(a.tallyCards)), canonical(b.tallyCards));
        assert.equals(canonical(a.tallyHoldings), canonical(b.tallyHoldings));
    });

    suite.test('退役的武將之後壽命耗盡死亡：退役不發虎符，死亡補發一張陣亡虎符（PROG-2-1993）', async () => {
        const adapter = new MemoryStorageAdapter();
        const a = createSession(adapter, [
            general('vet', 70, { isHistorical: true, maxLifespan: 71, primaryClass: 'Warrior' }),
        ]);
        await a.retireGeneral('vet');
        assert.equals(0, Object.values(a.tallyCards).length, '退役不發虎符');

        // 退役者仍留在名冊（只標 isMentorCard），壽命耗盡後的死亡結算補發一張，之後不重複
        for (let i = 0; i < 4; i += 1) a.spendLifespan('vet', 'breeding');
        await a.advanceSeason();
        await a.advanceSeason();
        await a.advanceSeason();
        const cards = Object.values(a.tallyCards).filter((c) => c.source === 'death');
        assert.equals(1, cards.length, '退役者死亡補發一張陣亡虎符');
        assert.equals('vet', cards[0].sourceGeneralUid);
        assert.equals(1, Object.keys(a.tallyCards).length);
    });

    suite.test('退役的武將純超齡（季結增齡）死亡，補發一張陣亡虎符且不重複（PROG-2-1993）', async () => {
        const adapter = new MemoryStorageAdapter();
        // 年齡已過壽命上限：季結增齡時以機率判定死亡，這裡強制擲出最小值讓它必死
        const a = createSession(adapter, [
            general('vet', 70, { isHistorical: true, maxLifespan: 70, primaryClass: 'Warrior' }),
        ]);
        await a.retireGeneral('vet');
        const died: string[] = [];
        a.setEventEmitter({
            emit: (name: string, payload?: unknown) => {
                if (name === GAME_SESSION_EVENTS.GeneralDied) died.push((payload as { generalId: string }).generalId);
            },
        });
        a.setRandomSource(() => 0);
        await a.advanceSeason();

        assert.equals('vet', died.join(','), '超齡退役者應由季結增齡死亡');
        assert.equals(1, Object.values(a.tallyCards).filter((c) => c.source === 'death').length, '超齡死亡補發陣亡虎符');
        await a.advanceSeason();
        assert.equals(1, Object.keys(a.tallyCards).length, '再過一季不重複補發');
    });

    suite.test('沒有出征戰績的名將死亡：仍產卡，但品質只有最低（R）', async () => {
        const adapter = new MemoryStorageAdapter();
        const a = createSession(adapter, [general('hero', 59.75, { isHistorical: true, maxLifespan: 60 })]);
        a.spendLifespan('hero', 'breeding');
        await a.advanceSeason();
        const cards = Object.values(a.tallyCards);
        assert.equals(1, cards.length);
        assert.equals('R', cards[0].quality);
    });

    return suite;
}
