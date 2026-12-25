import { assert, TestSuite } from '../../../../tests/TestRunner';
import { bind, general, newSession } from './kit';
import { buildMissionResultScreen } from '../../../../assets/scripts/ui/mission/MissionResultModel';

export function createTroopsReportSuite(): TestSuite {
    const suite = new TestSuite('任務回報：兵源增減要寫出來');
    suite.test('任務折損兵源後，回報卡要有「兵源」一格', async () => {
        for (let seed = 1; seed <= 60; seed += 1) {
            const s = await newSession(Array.from({ length: 14 }, (_, i) => general('g' + i, { str: 40, int: 40, lea: 40, pol: 40, cha: 40 })), seed);
            bind(s);
            const board = s.missionService!.getBoard();
            if (!board.ok) throw new Error('board');
            let i = 0;
            for (const m of board.value.missions) await s.missionService!.dispatch({ requestId: 'd' + i, missionId: m.id, generalIds: ['g' + i++] });
            // 量每一件任務結算當下真的改了多少兵源（不含換季自然補給）
            const delta = new Map<string, number>();
            const any = s as unknown as { _applyMissionLedger: (e: unknown, info: { missionId: string }) => void };
            const orig = any._applyMissionLedger.bind(s);
            any._applyMissionLedger = (e, info) => { const b = s.military.cityTroops; orig(e, info); delta.set(info.missionId, s.military.cityTroops - b); };
            const payload = await s.advanceSeason();
            const report = payload.hallMissionReport;
            const hit = [...delta.entries()].find(([, d]) => d !== 0);
            if (!report || !hit) continue;
            const idx = report.cards!.findIndex((c) => c.missionId === hit[0]);
            const view = buildMissionResultScreen(report.cards!.map((c) => ({ ...c, line: '' })) as never, idx, { season: 1, statsOf: () => undefined, tr: undefined } as never)!;
            console.log('  seed', seed, '任務', report.cards![idx].title, '兵源實際', hit[1], '回報格', JSON.stringify(view.gains.map((g) => g.label + g.value)), '文字', report.lines[idx]);
            assert.isTrue(view.gains.some((g) => String(g.icon) === 'troops') || report.lines[idx].includes('兵源'), '兵源實際變動 ' + hit[1] + '，回報卡與文字都沒有列出兵源');
            return;
        }
        throw new Error('沒有找到會動到兵源的種子');
    });
    return suite;
}
