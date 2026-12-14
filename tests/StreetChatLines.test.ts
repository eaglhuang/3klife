/**
 * StreetChatLines 測試（PROG-2-12180）
 * 獨立執行：npx ts-node --project tsconfig.test.json tests/StreetChatLines.test.ts
 */
import { assert, TestSuite } from './TestRunner';
import { STREET_CHAT_SKILLS, buildSkillChat, pickChatSkill } from '../assets/scripts/core/life/StreetChatLines';
import type { LifeSkillLineKind } from '../assets/scripts/core/dialogue/LifeSkillLineService';
import generic from '../assets/resources/data/life-skill-lines/zh-TW/trading.json';

export function createStreetChatLinesSuite(): TestSuite {
    const suite = new TestSuite('StreetChatLines (街上相遇聊天 PROG-2-12180)');
    const fake = { lineFor: (g: string, s: string, k: LifeSkillLineKind) => (g === 'mute' ? '' : `${g}:${s}:${k}`) };

    suite.test('甲開場、乙接話、甲收尾，共 3 句且說話者交替', () => {
        const c = buildSkillChat(fake, 'a', 'b', 'trading')!;
        assert.equals(3, c.length);
        assert.equals('a:trading:start', c[0].text);
        assert.equals('b:trading:good', c[1].text);
        assert.equals(1, c[1].who);
    });

    suite.test('缺句濾掉；不足 2 句回 null', () => {
        assert.equals(2, buildSkillChat(fake, 'a', 'mute', 'trading')!.length);
        assert.isTrue(buildSkillChat({ lineFor: () => '' }, 'a', 'b', 'x') === null);
    });

    suite.test('pickChatSkill 確定性且落在清單內；清單技能皆有量產台詞檔', () => {
        assert.equals(pickChatSkill(5), pickChatSkill(5));
        assert.isTrue(STREET_CHAT_SKILLS.includes(pickChatSkill(123456)));
        assert.isTrue(Object.keys(generic as Record<string, unknown>).length > 100, '實際台詞檔武將數');
    });
    return suite;
}

if (require.main === module) {
    createStreetChatLinesSuite()
        .run()
        .then((results) => {
            let failed = 0;
            for (const r of results) {
                console.log(`[${r.passed ? 'PASS' : 'FAIL'}] ${r.caseName}${r.passed ? '' : ' -> ' + r.error}`);
                if (!r.passed) failed++;
            }
            console.log(`\n${results.length - failed}/${results.length} passed`);
            process.exit(failed === 0 ? 0 : 1);
        });
}
