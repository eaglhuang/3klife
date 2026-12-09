/**
 * PrisonRecruitSession.test.ts — GameSession 招降成功流程、虎符轉移、舊資料相容
 */
import { assert, TestSuite } from './TestRunner';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import { createPrisonState, normalizePrisonState, type PrisonState } from '../assets/scripts/core/systems/PrisonerOfWar';
import { createTallyHoldings } from '../assets/scripts/core/systems/TigerTallyHoldings';
import { PrisonCellController } from '../assets/scripts/ui/core/PrisonCellController';

const GEN = { id: 'cap-1', name: '俘將', str: 50, lea: 50, int: 50, pol: 50, cha: 50, loyalty: 0 } as unknown as GeneralConfig;

function makeSession(): GameSession {
    const session = new GameSession();
    session.setRosterStore(new InMemoryRosterStore([]));
    session.setSaveService(new PlayerSaveService(new MemoryStorageAdapter()));
    session.setRandomSource(() => 0);
    return session;
}

/** 直接塞入監獄狀態與虎符（測試用，不經戰鬥流程） */
function seed(session: GameSession, prison: PrisonState<GeneralConfig>, tallyIds: string[], holders: Record<string, string | null> = {}): void {
    const s = session as unknown as Record<string, unknown>;
    s._prison = prison;
    s._tallyHoldings = { holders: { ...createTallyHoldings(tallyIds).holders, ...holders } };
}

function prisonerWith(extra: Record<string, unknown> = {}) {
    return {
        targetUid: 'cap-1',
        targetName: '俘將',
        imprisonedSeason: 4,
        capturedSeason: 4,
        factionId: 'wei',
        yieldPerSeason: { intel: 3, resource: 40 },
        general: { ...GEN },
        loyalty: 0,
        visits: 6,
        ...extra,
    };
}

export function createPrisonRecruitSessionSuite(): TestSuite {
    const suite = new TestSuite('PrisonRecruitSession (招降流程與虎符)');

    suite.test('招降成功：移出監獄、入我方名冊、虎符轉給他', async () => {
        const session = makeSession();
        seed(session, { ...createPrisonState<GeneralConfig>(), prisoners: [prisonerWith({ tallyId: 'tally-1' })] as never }, ['tally-1']);
        const res = await session.recruitImprisoned('cap-1');
        assert.isTrue(res !== null && res.ok);
        assert.equals(0, session.prison.prisoners.length);
        assert.isTrue(session.roster.some((g) => g.id === 'cap-1'));
        assert.equals('cap-1', (session as unknown as { _tallyHoldings: { holders: Record<string, string> } })._tallyHoldings.holders['tally-1']);
    });

    suite.test('招降成功但虎符已被我方武將持有：虎符不動', async () => {
        const session = makeSession();
        seed(session, { ...createPrisonState<GeneralConfig>(), prisoners: [prisonerWith({ tallyId: 'tally-1' })] as never }, ['tally-1'], { 'tally-1': 'our-general' });
        const res = await session.recruitImprisoned('cap-1');
        assert.isTrue(res !== null && res.ok);
        assert.equals('our-general', (session as unknown as { _tallyHoldings: { holders: Record<string, string> } })._tallyHoldings.holders['tally-1']);
    });

    suite.test('招降失敗：留在監獄並進入冷卻，冷卻中不擲骰', async () => {
        const session = makeSession();
        seed(session, { ...createPrisonState<GeneralConfig>(), prisoners: [prisonerWith({ loyalty: 100, visits: 0 })] as never }, []);
        (session as unknown as Record<string, unknown>)._random = () => 0.999;
        const failed = await session.recruitImprisoned('cap-1');
        assert.isFalse(failed !== null && failed.ok);
        assert.equals(1, session.prison.prisoners.length);
        const now = (session as unknown as { _clock: { state: { totalSeasonsElapsed: number } } })._clock.state.totalSeasonsElapsed;
        assert.equals(now + 2, session.prison.prisoners[0].recruitCooldownUntil ?? -1);
        let rolled = false;
        session.setRandomSource(() => { rolled = true; return 0; });
        const blocked = await session.recruitImprisoned('cap-1');
        assert.equals('COOLDOWN', blocked?.blockedBy ?? '');
        assert.isFalse(rolled);
    });

    suite.test('沒有武將快照的舊存檔俘虜不能招降，但仍在監獄列表顯示', async () => {
        const session = makeSession();
        const legacy = { targetUid: 'old-1', targetName: '舊俘', imprisonedSeason: 2, yieldPerSeason: { intel: 1, resource: 1 } };
        seed(session, { ...createPrisonState<GeneralConfig>(), prisoners: [legacy] as never }, []);
        const res = await session.recruitImprisoned('old-1');
        assert.equals('NO_GENERAL_DATA', res?.blockedBy ?? '');
        const view = new PrisonCellController({ session: session as never }).getView();
        assert.equals(true, view.actives.prisonRow0);
    });

    suite.test('舊存檔沒有 capturedSeason／factionId／yieldPerSeason 的俘虜仍會保留並顯示', () => {
        const raw = { prisoners: [{ targetUid: 'lost-1', targetName: '失蹤者', imprisonedSeason: 1 }, { targetUid: 'lost-2', imprisonedSeason: 1 }] };
        const state = normalizePrisonState(raw);
        assert.equals(2, state.prisoners.length);
        assert.equals('失蹤者', state.prisoners[0].targetName);
        assert.equals('lost-2', state.prisoners[1].targetName);
        const view = new PrisonCellController({ session: { prison: state, gameTime: { totalSeasonsElapsed: 5 } } as never }).getView();
        assert.equals(true, view.actives.prisonRow1);
        assert.equals('勢力：不詳', view.texts.prisonRowFaction0);
    });

    suite.test('存檔往返：招降相關欄位（忠誠、探望、快照、虎符）保留', async () => {
        const adapter = new MemoryStorageAdapter();
        const first = new GameSession();
        first.setRosterStore(new InMemoryRosterStore([]));
        first.setSaveService(new PlayerSaveService(adapter));
        seed(first, { ...createPrisonState<GeneralConfig>(), prisoners: [prisonerWith({ tallyId: 'tally-1' })] as never }, ['tally-1']);
        assert.isTrue((await first.recordPrisonVisit('cap-1'))?.ok === true);
        await first.save();
        const second = new GameSession();
        second.setRosterStore(new InMemoryRosterStore([]));
        second.setSaveService(new PlayerSaveService(adapter));
        assert.isTrue(await second.load());
        const p = second.prison.prisoners[0];
        assert.equals(7, p.visits ?? -1);
        assert.equals('tally-1', p.tallyId ?? '');
        assert.equals('cap-1', (p.general as { id: string }).id);
    });

    return suite;
}
