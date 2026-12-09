/**
 * StreetPraiseTrigger.test.ts — 作品賣出／技能升階時的街頭稱讚觸發（PROG-2-11269）
 *
 * 鎖住：機率未中不講；作品主人不會自己稱讚自己；作品賣出會講且稀有用第二句；
 * 講過之後有全域冷卻（不會連續刷屏）；技能未達 Lv3 且無作品不講。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { createStreetPraiseState, streetPraiseLineKey, type StreetPraiseData } from '../assets/scripts/core/dialogue/StreetPraise';
import { planStreetPraise, resolvePraiseText, type StreetPraisePasserby } from '../assets/scripts/core/dialogue/StreetPraiseTrigger';

const DATA_PATH = path.join(__dirname, '..', 'assets', 'resources', 'data', 'street-praise-lines.json');
const DATA = JSON.parse(fs.readFileSync(DATA_PATH, 'utf8')) as StreetPraiseData;
const ALWAYS: StreetPraiseData = { ...DATA, triggerChance: 1 };
const PASSERBY: StreetPraisePasserby[] = [
    { generalId: 'OWNER', personality: 'Brave', gender: 'male' },
    { generalId: 'P1', personality: 'Brave', gender: 'male' },
];

export function createStreetPraiseTriggerSuite(): TestSuite {
    const suite = new TestSuite('StreetPraiseTrigger (作品賣出／技能升階稱讚 PROG-2-11269)');

    suite.test('觸發機率設定在 0～1 之間，且機率未中時不講', () => {
        assert.isTrue(DATA.triggerChance >= 0 && DATA.triggerChance <= 1);
        const none = planStreetPraise({ ownerId: 'X', skillId: 'spear_drill', work: { workId: 'W', rarity: 'common' } },
            PASSERBY, createStreetPraiseState(), { ...DATA, triggerChance: 0 }, 1, 0, () => 0.5);
        assert.equals(null, none);
    });

    suite.test('作品主人不會自己稱讚自己：只剩主人時不講', () => {
        const onlyOwner = planStreetPraise({ ownerId: 'P1', skillId: 'spear_drill', work: { workId: 'W', rarity: 'common' } },
            [{ generalId: 'P1', personality: 'Brave', gender: 'male' }], createStreetPraiseState(), ALWAYS, 1, 0, () => 0);
        assert.equals(null, onlyOwner);
    });

    suite.test('作品賣出會講一句；稀有作品用第二句', () => {
        const pair = DATA.lines[streetPraiseLineKey('spear_drill', 'Brave', 'male')] as string[];
        const rare = planStreetPraise({ ownerId: 'OWNER', skillId: 'spear_drill', work: { workId: 'W', rarity: 'rare' } },
            PASSERBY, createStreetPraiseState(), ALWAYS, 1, 0, () => 0);
        assert.isTrue(rare !== null);
        if (!rare) return;
        assert.equals('P1', rare.speakerId);
        assert.equals(pair[1], rare.textKey);
    });

    suite.test('應景句優先：當天有應景句就用應景句，沒有才翻譯台詞 key', () => {
        const translate = (key: string) => `T:${key}`;
        assert.equals('T:life.praise.x', resolvePraiseText('life.praise.x', null, translate));
        assert.equals('T:life.praise.x', resolvePraiseText('life.praise.x', { text: '  ' }, translate));
        assert.equals('應景句', resolvePraiseText('life.praise.x', { text: '應景句' }, translate));
    });

    suite.test('講過之後有全域冷卻：冷卻時間內不講；冷卻過後換另一位路人可再講', () => {
        const passers: StreetPraisePasserby[] = [...PASSERBY, { generalId: 'P2', personality: 'Brave', gender: 'male' }];
        const event = { ownerId: 'OWNER', skillId: 'spear_drill', work: { workId: 'W', rarity: 'common' as const } };
        const first = planStreetPraise(event, passers, createStreetPraiseState(), ALWAYS, 1, 1000, () => 0);
        assert.isTrue(first !== null);
        if (!first) return;
        assert.equals('P1', first.speakerId);
        const pickLast = () => 0.99;
        const within = planStreetPraise(event, passers, first.nextState, ALWAYS, 1, 1000 + 1, pickLast);
        assert.equals(null, within, '冷卻時間內不講');
        const after = planStreetPraise(event, passers, first.nextState, ALWAYS, 1, 1000 + DATA.cooldownMs + 1, pickLast);
        assert.isTrue(after !== null, '冷卻過後可再講');
        if (after) assert.equals('P2', after.speakerId);
    });

    suite.test('技能未達 Lv3 且無作品不講；技能升到 Lv3 會講', () => {
        const low = planStreetPraise({ ownerId: 'OWNER', skillId: 'spear_drill', skillLevel: 2 },
            PASSERBY, createStreetPraiseState(), ALWAYS, 1, 0, () => 0);
        assert.equals(null, low);
        const up = planStreetPraise({ ownerId: 'OWNER', skillId: 'spear_drill', skillLevel: 3 },
            PASSERBY, createStreetPraiseState(), ALWAYS, 1, 0, () => 0);
        assert.isTrue(up !== null);
    });

    return suite;
}

if (require.main === module) {
    createStreetPraiseTriggerSuite()
        .run()
        .then((results) => {
            let failed = 0;
            for (const r of results) {
                const mark = r.passed ? 'PASS' : 'FAIL';
                console.log(`[${mark}] ${r.caseName}${r.passed ? '' : ' -> ' + r.error}`);
                if (!r.passed) failed++;
            }
            console.log(`\n${results.length - failed}/${results.length} passed`);
            process.exit(failed ? 1 : 0);
        });
}
