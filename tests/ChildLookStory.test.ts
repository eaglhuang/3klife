// @spec-source → 孩子換樣子小劇情
import { assert, TestSuite } from './TestRunner';
import { pickChildLookStory } from '../assets/scripts/core/systems/ChildLookStory';

export function createChildLookStorySuite(): TestSuite {
    const suite = new TestSuite('孩子換樣子小劇情');
    const table = require('../assets/resources/data/child-look-story.json');
    const roster = (age: number) => [{ id: 'child_first_year_entrusted', name: '祖念', age }];

    suite.test('預設關：不出卡', () => {
        assert.equals(false, table.enabled);
        assert.equals(null, pickChildLookStory(table, 5, 1, roster(11), () => false));
    });

    suite.test('打開後：11 歲一張、看過不重出、15 歲下一張', () => {
        const on = { ...table, enabled: true };
        const seen = new Set<string>();
        const at = (age: number) => pickChildLookStory(on, 5, 1, roster(age), (id) => seen.has(id));
        assert.equals(null, at(10.75));
        assert.equals('child_look_11', at(11)?.id);
        assert.equals('祖念', at(11)?.generalName);
        seen.add('child_look_11');
        assert.equals(null, at(14));
        assert.equals('child_look_15', at(15)?.id);
    });

    suite.test('每張卡在劇情設定都有「看過」那一筆', () => {
        const ids = new Set((require('../assets/resources/data/story-config.json').stories as Array<{ id: string }>).map((s) => s.id));
        for (const event of table.events) assert.isTrue(ids.has(`SEASON_STORY_${event.id}`), event.id);
    });

    suite.test('別的卡還沒看：換樣子卡讓位', () => {
        const { GameSession } = require('../assets/scripts/core/managers/GameSession');
        const s = Object.create(GameSession.prototype) as any;
        Object.assign(s, { _childLookStoryTable: { ...table, enabled: true }, _storyMeta: { seen: {} }, _roster: { getAll: () => roster(11) } });
        assert.equals('main', s._withChildLookCard([{ id: 'main' }], 5, 1).map((c: any) => c.id).join());
        s._storyMeta.seen.SEASON_STORY_main = {};
        assert.equals('main,child_look_11', s._withChildLookCard([{ id: 'main' }], 5, 1).map((c: any) => c.id).join());
    });

    return suite;
}
