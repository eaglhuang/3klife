import { TestSuite, assert } from './TestRunner';
import { createRivalWorld, type NationState, type RivalWorld } from '../assets/scripts/core/systems/RivalNations';
import { resolveRivalPlayerEvents } from '../assets/scripts/core/systems/RivalPlayerEvents';
import { respondToRivalProposal } from '../assets/scripts/core/systems/RivalProposals';

/** 舊版（HEAD 27805ccf5，含商隊）同一流程跑出的求盟季別基準：每季有提議就立刻回覆，求盟婉拒、交易拒絕（邦交固定回 40） */
const ALLIANCE_BASELINE = '1:shu:ALLIANCE,5:shu:ALLIANCE,10:shu:ALLIANCE,20:shu:ALLIANCE,31:shu:ALLIANCE';

/** 固定亂數（LCG）：同一種子每次跑出相同序列 */
function lcg(seed: number): () => number {
    let s = seed;
    return () => {
        s = (s * 1103515245 + 12345) % 2147483648;
        return s / 2147483648;
    };
}

/** 跨季帶著同一個 world 跑 40 季（不每季重建，冷卻會留下）；諸侯一半貪婪一半中性；每季有提議就立刻回覆 */
export function rhythmLog(): string[] {
    const random = lcg(20260101);
    const base = createRivalWorld();
    const axes = (greed: number, honor: number) => ({ aggression: 50, ambition: 50, greed, honor, cunning: 50, charm: 50, caution: 50 });
    const personalities: Record<string, unknown> = {};
    base.nations.forEach((n, i) => { personalities[n.id] = { rulerName: n.id, axes: i % 2 === 0 ? axes(90, 40) : axes(50, 50) }; });
    let world: RivalWorld = { nations: base.nations.map((n) => ({ ...n, relation: 40, allied: false, atWar: false })) };
    const log: string[] = [];
    for (let season = 1; season <= 40; season++) {
        world = { nations: world.nations.map((n, i) => ({ ...n, resources: { ...n.resources, gold: (season + i) % 3 === 0 ? 5000 : 0 } as NationState['resources'] })) };
        const result = resolveRivalPlayerEvents(world, season, { troops: 1000, food: 700 }, random, personalities as never);
        world = result.world;
        for (const n of result.world.nations) {
            if (!n.proposal) continue;
            log.push(`${season}:${n.id}:${n.proposal.kind}`);
            const answered = respondToRivalProposal(world, n.id, false, 700, season);
            world = { nations: answered.world.nations.map((m) => (m.id === n.id ? { ...m, relation: 40 } : m)) };
        }
    }
    return log;
}

export function createRivalCaravanRhythmSuite(): TestSuite {
    const suite = new TestSuite('RivalCaravanRhythm（商隊已砍，求盟節奏不變）');

    suite.test('固定亂數下新版不產生商隊（TRADE）提議', () => {
        assert.equals('', rhythmLog().filter((l) => l.endsWith(':TRADE')).join(','));
    });

    suite.test('固定亂數、跨季回覆流程下求盟（ALLIANCE）的季別與舊版基準完全相同', () => {
        assert.equals(ALLIANCE_BASELINE, rhythmLog().filter((l) => l.endsWith(':ALLIANCE')).join(','));
    });

    return suite;
}
