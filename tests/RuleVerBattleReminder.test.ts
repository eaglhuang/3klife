/** 戰鬥檔改了但 RULE_VER 沒動時要提醒 */
import { assert, TestSuite } from './TestRunner';

export function createRuleVerBattleReminderSuite(): TestSuite {
    const suite = new TestSuite('RuleVerBattleReminder（戰鬥檔改動提醒）');
    const tool = require('../tools_node/rule-ver-battle-reminder.js');
    const V = 'assets/scripts/shared/api/RuleVersion.ts';
    const F = 'assets/scripts/battle/models/Unit.ts';
    const run = (base: Record<string, string>, head: Record<string, string>) =>
        tool.findUnversioned(Object.keys({ ...base, ...head }), (p: string) => base[p] ?? null, (p: string) => head[p] ?? null);
    const ver = (n: number) => `export const RULE_VER: number = ${n};`;

    suite.test('改了數值、版本沒動 → 提醒；版本遞增 → 不提醒', () => {
        assert.equals(F, run({ [V]: ver(3), [F]: 'const a = 1;' }, { [V]: ver(3), [F]: 'const a = 2;' }).join());
        assert.equals(0, run({ [V]: ver(3), [F]: 'const a = 1;' }, { [V]: ver(4), [F]: 'const a = 2;' }).length);
    });
    suite.test('只改註解排版、畫面層、非戰鬥檔不提醒；新增與刪除要提醒', () => {
        assert.equals(0, run({ [V]: ver(3), [F]: 'const a = 1;' }, { [V]: ver(3), [F]: '// x\nconst  a = 1;' }).length);
        assert.equals(0, run({ [V]: ver(3) }, { [V]: ver(3), 'assets/scripts/battle/views/V.ts': 'x', 'assets/scripts/ui/A.ts': 'x' }).length);
        assert.equals(1, run({ [V]: ver(3) }, { [V]: ver(3), [F]: 'const a = 1;' }).length);
        assert.equals(1, run({ [V]: ver(3), [F]: 'const a = 1;' }, { [V]: ver(3) }).length);
    });
    return suite;
}
