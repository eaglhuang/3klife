import { TestSuite, assert } from './TestRunner';
import { resolveChildName, suggestChildName } from '../assets/scripts/core/systems/ChildNaming';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';

export function createChildNamingSuite(): TestSuite {
    const suite = new TestSuite('ChildNaming');
    const ctx = { childId: 'child_1', gender: '男', fatherName: '劉備', motherName: '孫尚香' };
    const reason = (input: string): string => {
        const r = resolveChildName(input, ctx);
        return r.ok ? r.name : r.reason;
    };

    suite.test('空白用預設名，且每次一樣', () => {
        assert.equals(suggestChildName(ctx), reason('  '));
        assert.isTrue(suggestChildName(ctx).startsWith('劉'));
    });

    suite.test('限 2 到 4 個字、要跟父或母的姓', () => {
        assert.equals('tooShort', reason('劉'));
        assert.equals('tooLong', reason('劉一二三四'));
        assert.equals('surname', reason('曹小虎'));
        assert.equals('劉小虎', reason(' 劉小虎 '));
        assert.equals('孫小虎', reason('孫小虎'));
    });
    suite.test('舊名冊（沒有 namedByPlayer）照樣能取名，只能取一次', async () => {
        services().initialize();
        const session = new GameSession();
        session.setRosterStore(new InMemoryRosterStore([]));
        session.setAutoSave(false);
        session.startNewGame(7);
        const person = (id: string, name: string, extra: object): GeneralConfig =>
            ({ id, name, faction: 'shu', gender: '男', age: 30, hp: 1000, str: 50, int: 50, lea: 50, pol: 50, cha: 50, luk: 50, ...extra }) as unknown as GeneralConfig;
        await session.addGenerals([
            person('liu', '劉備', {}),
            person('sun', '孫尚香', { gender: '女', pregnancySeasonsLeft: 0 }),
            person('child_1', '劉備之子', { age: 0, fatherId: 'liu', motherId: 'sun' }),
        ]);
        assert.equals(1, session.pendingChildNaming().length);
        const done = await session.renameChild('child_1', '劉小虎');
        assert.isTrue(done.ok);
        assert.equals(0, session.pendingChildNaming().length);
        assert.equals(false, (await session.renameChild('child_1', '劉阿斗')).ok);
    });
    return suite;
}
