import { TestSuite, assert } from './TestRunner';
import majorEventsData from '../assets/resources/data/life-major-events.json';
import { GameSession } from '../assets/scripts/core/managers/GameSession';
import {
    LIFE_BYTES_LIMIT, LIFE_TIER_LIMITS, addLifeEvent, isFirstBigWinDue, lifeEventsOfHappening, readLifeProfile, updateLifeProfile,
    type LifeProfileState,
} from '../assets/scripts/shared/LifeProfileStore';
import { LIFE_EVENT_ZH, lifeEventLine } from '../assets/scripts/shared/LifeProfileEventLine';
import { fameChampionIds, type CeremonyBoard } from '../assets/scripts/core/systems/YearEndCeremonyPodium';

function record(state: LifeProfileState, kind: string, actorId: string, targetId: string | null, season: number, grade?: string): number {
    const notes = lifeEventsOfHappening(state, { kind, actorId, targetId, extra: grade ? { grade } : {} });
    for (const n of notes) updateLifeProfile(state, n.id, 'mid', (p) => addLifeEvent(p, { type: n.type, season, target: n.target }));
    return notes.length;
}

export function createLifeProfileEventsSuite(): TestSuite {
    const suite = new TestSuite('LifeProfileEvents');

    suite.test('打工只記第一次與大成功', () => {
        const state: LifeProfileState = {};
        record(state, 'work', 'a', null, 1, 'ok');
        assert.equals(0, record(state, 'work', 'a', null, 2, 'ok'));
        assert.equals(0, record(state, 'work', 'a', null, 2, 'flop'));
        record(state, 'work', 'a', null, 3, 'great');
        record(state, 'work', 'a', null, 3, 'great');
        assert.equals('worked,workGreat', readLifeProfile(state, 'a')!.events.map((e) => e.type).join(','));
    });

    suite.test('吵架、和好兩邊都記相關人', () => {
        const state: LifeProfileState = {};
        record(state, 'quarrel', 'a', 'b', 1);
        record(state, 'reconcile', 'a', 'b', 2);
        assert.equals('quarrel1a,reconcile2a', readLifeProfile(state, 'b')!.events.map((e) => `${e.type}${e.season}${e.target}`).join(','));
        assert.equals(0, record(state, 'chat', 'a', 'b', 3));
        assert.equals(0, record(state, 'quarrel', 'a', null, 3));
    });

    suite.test('超過件數與 36KB 照現有規則淘汰', () => {
        const state: LifeProfileState = {};
        updateLifeProfile(state, 'g0', 'mid', (p) => addLifeEvent(p, { type: 'married', season: 0, target: 'g1' }));
        for (let s = 1; s <= 30; s++) record(state, 'quarrel', 'g0', 'g1', s);
        const events = readLifeProfile(state, 'g0')!.events;
        assert.equals(LIFE_TIER_LIMITS.mid.events, events.length);
        assert.isTrue(events.some((e) => e.type === 'married'), '重要大事保留');
        for (let i = 0; i < 320; i++) {
            for (let s = 1; s <= 8; s++) record(state, 'quarrel', `g${i * 2}`, `g${i * 2 + 1}`, s);
        }
        const size = JSON.stringify(state.lifeProfile).length + (state.lordDict?.length ?? 0);
        assert.isTrue(size <= LIFE_BYTES_LIMIT, `${size}`);
        assert.isTrue(readLifeProfile(state, 'g0')!.events.some((e) => e.type === 'married'), '壓縮後重要大事仍在');
    });

    suite.test('四類各回固定句型鍵與參數', () => {
        const name = (id: string): string => `名${id}`;
        for (const type of ['worked', 'workGreat', 'quarrel', 'reconcile', 'rewarded'] as const) {
            for (const target of ['', 'b']) {
                const line = lifeEventLine({ type, season: 1, target }, name, 'a')!;
                assert.isTrue(!!LIFE_EVENT_ZH[line.key], line.key);
                assert.equals(LIFE_EVENT_ZH[line.key].split('{').length - 1, line.args.length);
            }
        }
        assert.isTrue(lifeEventLine({ type: 'defeat', season: 1, target: '' }, name, 'a') === null);
    });

    suite.test('得獎只收自家榜首', () => {
        const entry = (rank: number, isPlayer: boolean, generalId: string) => ({ rank, isPlayer, generalId, name: generalId, score: 1, gender: 'M' as const });
        const board = (entries: CeremonyBoard['entries']): CeremonyBoard => ({ id: 'kills', entries, seconds: 4, playerInTop3: true });
        assert.equals('a', fameChampionIds([board([entry(1, true, 'a'), entry(2, true, 'b')]), board([entry(1, false, 'c')]), board([entry(1, true, 'a')])]).join(','));
    });

    suite.test('美女大會：只記自家、有名望獎的名次', () => {
        const session = new GameSession(71);
        session.startNewGame(71);
        const own = 'diao-chan';
        (session as unknown as { _roster: { replaceAll(l: unknown[]): void } })._roster.replaceAll([{ id: own, templateId: own, name: own, faction: 'player', age: 20, status: 'Active' }]);
        session.noteBeautyAward('not-mine', 1);
        session.noteBeautyAward(own, 4);
        assert.equals(0, session.lifeFileOf(own).events.filter((e) => e.type.startsWith('beauty')).length);
        session.noteBeautyAward(own, 2);
        session.noteBeautyAward(own, 2);
        assert.equals('beautyPlace', session.lifeFileOf(own).events.filter((e) => e.type.startsWith('beauty')).map((e) => e.type).join());
        assert.equals(null, session.lifeProfileOf('not-mine'));
    });

    suite.test('首任主帥凱旋只記一次，且主將需在出征名單內', () => {
        const state: LifeProfileState = {};
        assert.equals(false, isFirstBigWinDue(state, 'a', ['a'], 'enemy-win'));
        assert.equals(false, isFirstBigWinDue(state, 'a', ['b'], 'player-win'));
        assert.equals(false, isFirstBigWinDue(state, null, ['a'], 'player-win'));
        assert.equals(true, isFirstBigWinDue(state, 'a', ['a', 'b'], 'player-win'));
        updateLifeProfile(state, 'a', 'mid', (p) => addLifeEvent(p, { type: 'bigWin', season: 1, target: '' }));
        assert.equals(false, isFirstBigWinDue(state, 'a', ['a'], 'player-win'));
    });

    suite.test('大事對照表含首勝與被俘兩列', () => {
        const rows = (majorEventsData as { rows: { type: string; ids: string[]; titleKey: string }[] }).rows;
        const bigWin = rows.find((r) => r.type === 'bigWin');
        const captured = rows.find((r) => r.type === 'captured');
        assert.equals('le_02', bigWin!.ids[0]);
        assert.equals('life.file.major.le_02', bigWin!.titleKey);
        assert.equals('le_07', captured!.ids[0]);
        assert.equals('life.file.major.le_07', captured!.titleKey);
    });

    return suite;
}
