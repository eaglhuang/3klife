// @spec-source → PROG-2-12594（任務板依麾下武將）
import { readFileSync } from 'fs';
import { TestSuite, assert } from './TestRunner';
import { outingCandidates } from '../assets/scripts/core/outing/OutingCandidates';
import type { DeployCheck } from '../assets/scripts/core/systems/BattleRoster';

export function createOutingRosterSourceSuite(): TestSuite {
    const suite = new TestSuite('OutingRosterSource');

    suite.test('精力不足照樣可派，其他擋出戰的原因照擋', () => {
        const checks: Record<string, DeployCheck> = {
            ok: { eligible: true, reasons: [] },
            tired: { eligible: false, reasons: ['low-vitality'] },
            child: { eligible: false, reasons: ['underage'] },
            both: { eligible: false, reasons: ['low-vitality', 'on-hall-mission'] },
            unknown: { eligible: false, reasons: [] },
        };
        const got = outingCandidates(Object.keys(checks).map((id) => ({ id })), (id) => checks[id]);
        assert.equals('ok,tired', got.map((g) => g.id).join());
    });

    suite.test('出巡選將只列自家名冊，不拿全武將表', () => {
        const src = readFileSync('assets/scripts/ui/scenes/LobbyScene.ts', 'utf8');
        const body = src.slice(src.indexOf('private _openOuting(): void {'));
        const roster = body.slice(0, body.indexOf('new OutingFlow('));
        assert.isTrue(roster.includes('ownedLivingGenerals(session.roster)'));
        assert.isTrue(!roster.includes('this._generals'));
    });

    return suite;
}
