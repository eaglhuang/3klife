/**
 * TournamentPrepMark.test.ts — 名將挑戰賽培育期推薦的延伸（PROG-2-10096）：
 * 培育畫面「本屆推薦」標記與排序（只在從去培育進來時）、比賽後一行兵種命中說明。
 */
import { assert, TestSuite } from './TestRunner';
import { InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { NurtureService } from '../assets/scripts/core/services/NurtureService';
import { UnveilingService } from '../assets/scripts/core/services/UnveilingService';
import { chooseFate, unveilGeneral, UnveilingGeneral } from '../assets/scripts/core/systems/Unveiling';
import { NurtureFlowController } from '../assets/scripts/ui/core/NurtureFlowController';
import { aptitudeMatchesPrepTroops, tournamentLineupTroopNote } from '../assets/scripts/core/systems/TournamentPrepHints';

function seeded(seed: number): () => number {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

function child(id: string, troopAptitude: Record<string, string>): UnveilingGeneral {
    const base = {
        id, name: id, faction: 'shu', gender: '男', age: 15, status: 'Mystery', hp: 800,
        str: 60, int: 50, lea: 55, pol: 40, cha: 45, luk: 30,
        hiddenFlags: ['mystery-phase'], genes: [], troopAptitude,
    } as unknown as UnveilingGeneral;
    return unveilGeneral(base).general;
}

/** 四位待選宿命的子嗣，原本順序 a、b、c、d */
function makeFlow(): NurtureFlowController {
    const children = [
        child('a', { ARCHER: 'A', INFANTRY: 'C' }),
        child('b', { CAVALRY: 'C', NAVY: 'D' }),
        child('c', { ENGINEER: 'B' }),
        child('d', { NAVY: 'A' }),
    ];
    const roster = new InMemoryRosterStore(children);
    const nurture = new NurtureService(roster, { random: seeded(7), currentSeason: () => 3 });
    return new NurtureFlowController({
        roster,
        unveiling: new UnveilingService(roster, seeded(3)),
        nurture,
        loadMentorCards: async () => [],
        persist: async () => undefined,
    });
}

function ids(flow: NurtureFlowController): string {
    return flow.candidates().map((g) => g.id).join(',');
}

export function createTournamentPrepMarkSuite(): TestSuite {
    const suite = new TestSuite('TournamentPrepMark');

    suite.test('適性對照：A、B 命中；C、D 不命中；ENGINEER 等於攻城（SIEGE）；沒有推薦不命中', () => {
        assert.isTrue(aptitudeMatchesPrepTroops({ ARCHER: 'A' }, ['ARCHER']));
        assert.isTrue(aptitudeMatchesPrepTroops({ ENGINEER: 'B' }, ['SIEGE']));
        assert.isFalse(aptitudeMatchesPrepTroops({ ARCHER: 'C' }, ['ARCHER']));
        assert.isFalse(aptitudeMatchesPrepTroops({ NAVY: 'A' }, ['ARCHER']));
        assert.isFalse(aptitudeMatchesPrepTroops({ ARCHER: 'A' }, []));
        assert.isFalse(aptitudeMatchesPrepTroops(undefined, ['ARCHER']));
        assert.isTrue(aptitudeMatchesPrepTroops({ INFANTRY: 'A' }, ['SHIELD']), '盾兵看步兵適性');
        assert.isTrue(aptitudeMatchesPrepTroops({ INFANTRY: 'B' }, ['PIKE']), '長槍兵看步兵適性');
        assert.isFalse(aptitudeMatchesPrepTroops({ INFANTRY: 'C' }, ['SHIELD', 'PIKE']));
    });

    suite.test('去培育進來：命中推薦的子嗣排前面、其餘保持原順序，翻頁列標「本屆推薦」', () => {
        const flow = makeFlow();
        assert.equals('a,b,c,d', ids(flow));
        flow.setPrepRecommend(['ARCHER', 'SIEGE']);
        assert.equals('a,c,b,d', ids(flow));
        flow.select('c');
        const view = flow.getView();
        assert.contains(view.texts.flowPager, '本屆推薦');
        flow.select('b');
        assert.isFalse(flow.getView().texts.flowPager.includes('本屆推薦'), '未命中的不標記');
    });

    suite.test('去培育按兩次：結果相同，不會重複排序', () => {
        const flow = makeFlow();
        flow.setPrepRecommend(['ARCHER', 'SIEGE']);
        const first = ids(flow);
        flow.setPrepRecommend(['ARCHER', 'SIEGE']);
        assert.equals(first, ids(flow));
    });

    suite.test('從其他入口進來（傳 null）或關掉再開：恢復原順序、不標記', () => {
        const flow = makeFlow();
        flow.setPrepRecommend(['ARCHER', 'SIEGE']);
        flow.setPrepRecommend(null);
        assert.equals('a,b,c,d', ids(flow));
        flow.select('a');
        assert.isFalse(flow.getView().texts.flowPager.includes('本屆推薦'));
    });

    suite.test('比賽後一行：命中時說「維持」，沒命中時說怎麼調，沒有推薦時說照戰力排', () => {
        const hit = tournamentLineupTroopNote(['ARCHER'], [{ ARCHER: 'A' }, undefined]);
        assert.contains(hit, '陣容有推薦兵種：弓兵');
        assert.contains(hit, '下次維持這個方向');
        const miss = tournamentLineupTroopNote(['ARCHER', 'NAVY'], [{ CAVALRY: 'A' }]);
        assert.contains(miss, '陣容沒有推薦兵種');
        assert.contains(miss, '弓兵、水軍');
        assert.equals('本屆沒有兵種推薦，陣容照戰力排。', tournamentLineupTroopNote([], [{ ARCHER: 'A' }]));
    });

    return suite;
}
