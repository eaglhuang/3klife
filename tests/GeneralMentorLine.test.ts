import { TestSuite, assert } from './TestRunner';
import { buildMentorLines, mentorBadgeKind } from '../assets/scripts/ui/components/general-detail/GeneralMentorLine';
import mentorsJson from '../assets/resources/data/general-mentors.json';

const tr = (_k: string, zh: string): string => zh;
const names: Record<string, string> = { 'zhang-zhao': '張昭', 'liu-bei': '劉備' };
const entries = [
    { generalId: 'a', mentorId: 'liu-bei', grade: 'history' },
    { generalId: 'b', mentorId: 'zhang-zhao', grade: 'romance' },
    { generalId: 'c', mentorId: 'npc-x', grade: 'folk', folkKind: 'legend' },
    { generalId: 'd', mentorId: 'liu-bei', grade: 'folk', folkKind: 'fiction' },
    { generalId: 'e', mentorId: 'liu-bei', grade: 'history' },
    { generalId: 'e', mentorId: 'zhang-zhao', grade: 'history' },
    { generalId: 'e', mentorId: 'liu-bei', grade: 'romance' },
];
const npcs = [{ id: 'npc-x', nameKey: 'k.npc.x' }];
const run = (generalId: string, enabled = true) => buildMentorLines({
    generalId, entries, npcMentors: npcs, generalName: (id) => names[id], enabled,
    tr: (k, zh) => (k === 'k.npc.x' ? '路人師' : tr(k, zh)),
});

export function createGeneralMentorLineSuite(): TestSuite {
    const suite = new TestSuite('GeneralMentorLine');

    suite.test('三種徽記各一筆：正史金、演義銀、傳說／虛構灰且寫明', () => {
        assert.equals('正史', run('a')[0].badgeText);
        assert.equals('#D4A530', run('a')[0].badgeColor);
        assert.equals('演義', run('b')[0].badgeText);
        assert.equals('#B8BEC6', run('b')[0].badgeColor);
        assert.equals('傳說', run('c')[0].badgeText);
        assert.equals('虛構', run('d')[0].badgeText);
        assert.equals('#8A8A8A', run('d')[0].badgeColor);
    });

    suite.test('老師名字：武將走總表、NPC 走 nameKey', () => {
        assert.equals('張昭', run('b')[0].mentorName);
        assert.equals('路人師', run('c')[0].mentorName);
    });

    suite.test('沒資料或旗標關閉不顯示；最多 2 筆', () => {
        assert.equals(0, run('nobody').length);
        assert.equals(0, run('a', false).length);
        assert.equals(2, run('e').length);
    });

    suite.test('查不到老師名字的筆數不顯示，不外露英文鍵名', () => {
        const lines = buildMentorLines({ generalId: 'a', entries, npcMentors: npcs, generalName: () => null, tr });
        assert.equals(0, lines.length);
    });

    suite.test('真實資料：有資料的武將都能顯示、每人至多 2 筆', () => {
        const all = (mentorsJson.entries as Array<{ generalId: string }>).map((e) => e.generalId);
        for (const id of new Set(all)) {
            const lines = buildMentorLines({ generalId: id, generalName: (m) => m, tr: (k, zh) => zh || k });
            assert.isTrue(lines.length <= 2, `${id} 至多 2 筆`);
        }
    });

    suite.test('mentorBadgeKind：未知 grade 回 null；folk 沒標 folkKind 當虛構', () => {
        assert.equals(null, mentorBadgeKind({ generalId: 'a', mentorId: 'b', grade: 'weird' }));
        assert.equals('fiction', mentorBadgeKind({ generalId: 'a', mentorId: 'b', grade: 'folk' }));
        assert.equals('legend', mentorBadgeKind({ generalId: 'a', mentorId: 'b', grade: 'folk', folkKind: 'legend' }));
    });

    suite.test('未知 grade 的筆數略過，不佔 2 筆名額；後面合法的仍顯示', () => {
        const mixed = [
            { generalId: 'z', mentorId: 'liu-bei', grade: 'weird' },
            { generalId: 'z', mentorId: 'liu-bei', grade: 'history' },
            { generalId: 'z', mentorId: 'zhang-zhao', grade: 'romance' },
        ];
        const lines = buildMentorLines({ generalId: 'z', entries: mixed, npcMentors: npcs, generalName: (id) => names[id], tr });
        assert.equals(2, lines.length, '兩筆合法');
        assert.equals('正史', lines[0].badgeText);
    });

    suite.test('老師名字查不到的筆數略過，後面查得到的仍顯示；NPC 缺譯（回鍵名）也略過', () => {
        const rows = [
            { generalId: 'y', mentorId: 'ghost', grade: 'history' },
            { generalId: 'y', mentorId: 'npc-x', grade: 'history' },
            { generalId: 'y', mentorId: 'liu-bei', grade: 'history' },
        ];
        const lines = buildMentorLines({ generalId: 'y', entries: rows, npcMentors: npcs, generalName: (id) => names[id], tr: (k, zh) => (k === 'k.npc.x' ? k : zh) });
        assert.equals(1, lines.length, '只剩劉備');
        assert.equals('劉備', lines[0].mentorName);
    });

    suite.test('徽記文字走翻譯函式：缺譯用中文後備，有譯用譯文', () => {
        const lines = buildMentorLines({ generalId: 'a', entries, npcMentors: npcs, generalName: (id) => names[id], tr: (k, zh) => (k.endsWith('.history') ? 'Canon' : zh) });
        assert.equals('Canon', lines[0].badgeText);
        assert.equals('演義', buildMentorLines({ generalId: 'b', entries, npcMentors: npcs, generalName: (id) => names[id], tr })[0].badgeText);
    });

    return suite;
}
