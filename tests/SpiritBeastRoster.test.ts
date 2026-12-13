import rosterConfigRaw from '../assets/resources/data/spirit-beast-roster.json';
import {
    beastWeights,
    loadSpiritBeastRosterConfig,
    normalizeBeastStage,
    resolveDebutTrigger,
    rollSpiritBeast,
    type BeastRollInput,
} from '../assets/scripts/core/systems/SpiritBeastRoster';
import { TestSuite, assert } from './TestRunner';

const config = loadSpiritBeastRosterConfig(rosterConfigRaw);

const base = (over: Partial<BeastRollInput> = {}): BeastRollInput => ({
    generalId: 'G1',
    incarnation: 2,
    saveSeed: 12345,
    ritualSeason: 3,
    nativeBeast: 'qilin',
    teacherColors: [],
    collectedBeasts: ['xuanwu', 'zhuque', 'qilin', 'baihu', 'qinglong'],
    ...over,
});

export function createSpiritBeastRosterSuite(): TestSuite {
    const suite = new TestSuite('SpiritBeastRoster (命紋靈獸輪換與初陣揚名 PROG-2-10464)');

    suite.test('設定載入：缺欄位、原型數不對、色碼指向未知原型一律 fail-fast', () => {
        assert.throws(() => loadSpiritBeastRosterConfig({ ...rosterConfigRaw, beasts: ['xuanwu'] }));
        assert.throws(() => loadSpiritBeastRosterConfig({ ...rosterConfigRaw, rotation: undefined }));
        assert.throws(() => loadSpiritBeastRosterConfig({
            ...rosterConfigRaw,
            colorToBeast: { blue: 'nope' },
        }));
        assert.throws(() => loadSpiritBeastRosterConfig({
            ...rosterConfigRaw,
            rotation: { ...rosterConfigRaw.rotation, native: 'x' },
        }));
        assert.equals(6, config.beasts.length);
    });

    suite.test('第 1 世固定本命，不論亂數種子', () => {
        for (let seed = 0; seed < 20; seed += 1) {
            assert.equals('qilin', rollSpiritBeast(base({ incarnation: 1, saveSeed: seed }), config));
        }
    });

    suite.test('權重：本命 30、其餘 14；師傅因子色各 +10；未收集 ×1.5；金色不加權', () => {
        const w = beastWeights(base({
            teacherColors: ['green', 'blue'],
            collectedBeasts: ['xuanwu', 'zhuque', 'qilin', 'baihu', 'qinglong'],
        }), config);
        assert.equals(40, w.get('qilin'));   // 30 + 10（綠）
        assert.equals(24, w.get('xuanwu'));  // 14 + 10（藍）
        assert.equals(14, w.get('zhuque'));
        assert.equals(21, w.get('yinglong')); // 14 × 1.5（未收集）

        const gold = beastWeights(base({ teacherColors: ['gold', 'gold'] }), config);
        assert.equals(30, gold.get('qilin'));
        assert.equals(14, gold.get('xuanwu'));
    });

    suite.test('同輸入同結果（存讀檔不重抽）；輸出必為六原型之一', () => {
        const input = base({ teacherColors: ['pink', 'white'], collectedBeasts: [] });
        const first = rollSpiritBeast(input, config);
        assert.equals(first, rollSpiritBeast(input, config));
        assert.isTrue(config.beasts.includes(first));
    });

    suite.test('抽取分布：樣本足夠時本命權重明顯高於其他原型', () => {
        const counts: Record<string, number> = {};
        const N = 3000;
        for (let i = 0; i < N; i += 1) {
            const beast = rollSpiritBeast(base({ saveSeed: i * 7919, collectedBeasts: config.beasts }), config);
            counts[beast] = (counts[beast] ?? 0) + 1;
        }
        // 全收集、無師傅加成時，本命期望 30/100
        assert.inRange((counts.qilin ?? 0) / N, 0.25, 0.35);
        assert.inRange((counts.xuanwu ?? 0) / N, 0.10, 0.18);
    });

    suite.test('初陣揚名：需儀式完成、首次發動、有來源，且一世一次', () => {
        const ok = resolveDebutTrigger({ ritualDone: true, debutDone: false, lifeSkillUsedThisBattle: true, source: 'factor' }, config);
        assert.isTrue(ok.trigger);
        assert.equals(config.debut.atkMul, ok.atkMul);
        assert.equals(config.debut.durationSec, ok.durationSec);

        assert.isFalse(resolveDebutTrigger({ ritualDone: false, debutDone: false, lifeSkillUsedThisBattle: true, source: 'factor' }, config).trigger);
        assert.isFalse(resolveDebutTrigger({ ritualDone: true, debutDone: true, lifeSkillUsedThisBattle: true, source: 'factor' }, config).trigger);
        assert.isFalse(resolveDebutTrigger({ ritualDone: true, debutDone: false, lifeSkillUsedThisBattle: false, source: 'factor' }, config).trigger);
        assert.isFalse(resolveDebutTrigger({ ritualDone: true, debutDone: false, lifeSkillUsedThisBattle: true, source: 'none' }, config).trigger);
    });

    suite.test('初陣揚名：只有家學奧義也能代替觸發；未觸發時加成為 1 與 0 秒', () => {
        const home = resolveDebutTrigger({ ritualDone: true, debutDone: false, lifeSkillUsedThisBattle: true, source: 'homeSecret' }, config);
        assert.isTrue(home.trigger);
        const none = resolveDebutTrigger({ ritualDone: true, debutDone: false, lifeSkillUsedThisBattle: true, source: 'none' }, config);
        assert.equals(1, none.atkMul);
        assert.equals(0, none.durationSec);
    });

    suite.test('三段覺醒：缺值與非法值視為 1，合法值保留', () => {
        assert.equals(1, normalizeBeastStage(undefined));
        assert.equals(1, normalizeBeastStage(0));
        assert.equals(1, normalizeBeastStage('2'));
        assert.equals(2, normalizeBeastStage(2));
        assert.equals(3, normalizeBeastStage(3));
    });

    return suite;
}
