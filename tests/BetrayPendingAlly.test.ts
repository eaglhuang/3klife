/** 邀到待命盟軍後，那一家不再是盟友（背盟、解盟、宣戰等）：作廢；作廢時不寫冷卻、不扣次數 */
import { assert, TestSuite } from './TestRunner';
import { GameSession } from '../assets/scripts/core/managers/GameSession';
import { createRivalWorld, declareWar, fromTreatyWorld, toTreatyWorld, type RivalWorld } from '../assets/scripts/core/systems/RivalNations';
import { betrayAlliance, type TreatyContext } from '../assets/scripts/core/systems/diplomacy/AllianceTreaty';

const NATION = 'wu';
const PENDING = { nationId: NATION, generalId: 'g-test', generalName: '甲', troop: 'cavalry', nationTroops: 3000 };

/** 基準世界：指定勢力結盟（未滅亡） */
function alliedWorld(allied: boolean): RivalWorld {
    const base = createRivalWorld();
    return { ...base, nations: base.nations.map((n) => (n.id === NATION ? { ...n, allied, atWar: false, fallen: false } : n)) };
}

async function newSessionWithPending(): Promise<GameSession> {
    const session = new GameSession(1);
    session.setAutoSave(false);
    await session.setRivals(alliedWorld(true));
    (session as unknown as { _pendingAlly: unknown })._pendingAlly = { ...PENDING };
    return session;
}

function hasPending(session: GameSession): boolean {
    return (session as unknown as { _pendingAlly: unknown })._pendingAlly !== null;
}

function ctx(over: Partial<TreatyContext> = {}): TreatyContext {
    return { season: 10, playerPower: 200, ...over };
}

export function createBetrayPendingAllySuite(): TestSuite {
    const suite = new TestSuite('BetrayPendingAlly（不再是盟友的待命盟軍作廢）');

    suite.test('玩家宣戰：待命盟軍作廢，開戰取不到', async () => {
        const session = await newSessionWithPending();
        const r = declareWar(alliedWorld(true), NATION);
        assert.isTrue(r.ok);
        await session.setRivals(r.world);
        assert.isFalse(hasPending(session));
        assert.equals(null, session.takePendingAlly());
    });

    suite.test('玩家背盟（betrayAlliance）：待命盟軍作廢', async () => {
        const session = await newSessionWithPending();
        const r = betrayAlliance(toTreatyWorld(alliedWorld(true)), NATION, ctx());
        assert.isTrue(r.ok);
        await session.setRivals(fromTreatyWorld(alliedWorld(true), r.world));
        assert.isFalse(hasPending(session));
        assert.equals(null, session.takePendingAlly());
    });

    suite.test('解盟（任何經 setRivals 寫回的 allied=false）：待命盟軍作廢', async () => {
        const session = await newSessionWithPending();
        await session.setRivals(alliedWorld(false));
        assert.isFalse(hasPending(session));
    });

    suite.test('AI 背盟或季末結算把 allied 改成 false：開戰時作廢', async () => {
        const session = await newSessionWithPending();
        (session as unknown as { _rivals: RivalWorld })._rivals = alliedWorld(false);
        assert.equals(null, session.takePendingAlly());
    });

    suite.test('先背盟、同季又結盟：背盟當下已作廢，再結盟不會復活', async () => {
        const session = await newSessionWithPending();
        await session.setRivals(alliedWorld(false));
        await session.setRivals(alliedWorld(true));
        assert.isFalse(hasPending(session));
        assert.equals(null, session.takePendingAlly());
    });

    suite.test('仍是盟友：照常帶上場', async () => {
        const session = await newSessionWithPending();
        await session.setRivals(alliedWorld(true));
        assert.isTrue(hasPending(session));
        const taken = session.takePendingAlly();
        assert.isTrue(taken !== null);
        assert.equals('g-test', taken!.ref.generalId);
    });

    suite.test('作廢後可重新邀請，且冷卻與次數沒被扣', async () => {
        const session = await newSessionWithPending();
        const inner = session as unknown as { _allyAid: { generalCooldowns: unknown; history: unknown[] } };
        const cooldownsBefore = JSON.stringify(inner._allyAid.generalCooldowns);
        const historyBefore = inner._allyAid.history.length;
        await session.setRivals(declareWar(alliedWorld(true), NATION).world);
        assert.equals(null, session.takePendingAlly());
        await session.setRivals(alliedWorld(true));
        const out = session.inviteAllyAid();
        assert.isTrue(out.status === 'accepted' || out.status === 'declined', `重新邀請應可再答應或拒絕，實際 ${out.status}`);
        assert.equals(cooldownsBefore, JSON.stringify(inner._allyAid.generalCooldowns));
        assert.equals(historyBefore, inner._allyAid.history.length);
    });

    return suite;
}
