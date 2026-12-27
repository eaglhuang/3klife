/** 任務回報要列出兵源增減（雲端抓蟲 D3） */
import { assert, TestSuite } from './TestRunner';
import { rewardParts } from '../assets/scripts/core/mission/MissionReactionCards';
import { buildMissionResultScreen } from '../assets/scripts/ui/mission/MissionResultModel';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';

const card = (troops: number) => ({
    missionId: 'M1', title: '剿匪', generalId: 'g', generalName: '甲', tier: 'fail', friendship: 0, fame: 0, officerExp: 0, line: '',
    gains: { grain: 0, gold: 0, silver: 0, generalExp: 0, troops },
}) as never;

export function createMissionReportTroopsSuite(): TestSuite {
    const suite = new TestSuite('MissionReportTroops（任務回報列兵源）');
    suite.test('回報卡與堆疊卡都有兵源一項；沒變動不列', () => {
        const view = buildMissionResultScreen([card(-30)], 0, { season: 1, statsOf: () => undefined } as never)!;
        assert.isTrue(view.gains.some((g) => g.icon === 'troops' && g.value === '−30'));
        assert.equals('兵源 -30', rewardParts(card(-30), (k: string) => (k === 'ui.resource.troops' ? '兵源' : k)).join(''));
        assert.equals(0, rewardParts(card(0), (k: string) => k).length);
    });
    suite.test('任務入帳的兵源增減會記在該任務名下', () => {
        const session = new GameSession();
        session.setRosterStore(new InMemoryRosterStore([]));
        session.startNewGame(3);
        const inner = session as unknown as {
            _applyMissionLedger(e: unknown, info: unknown): void;
            _missionSettleByMission: Map<string, { troops: number }>;
        };
        const before = session.military.cityTroops;
        inner._applyMissionLedger([{ missionId: 'M1', generalId: 'g', tier: 'fail', kind: 'resource', res: 'troops', amount: -30 }], { missionId: 'M1', tier: 'fail' });
        assert.equals(session.military.cityTroops - before, inner._missionSettleByMission.get('M1')!.troops);
        assert.isTrue(session.military.cityTroops < before, '前提：兵源有減少');
    });
    return suite;
}
