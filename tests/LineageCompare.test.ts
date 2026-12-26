// 親子比一比：像誰、超過父母、兵種與因子的來源推測、未開獎與未發現不露數值
import { TestSuite, assert } from './TestRunner';
import { buildLineageCompare, likeWhom } from '../assets/scripts/ui/core/LineageCompareModel';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';

const who = (id: string, stats: number[], extra: Record<string, unknown> = {}): GeneralConfig => ({
    id, name: id, str: stats[0], int: stats[1], lea: stats[2], pol: stats[3], cha: stats[4], ...extra,
} as unknown as GeneralConfig);

const FATHER = who('f', [80, 40, 60, 40, 40], { troopAptitude: { CAVALRY: 'A', ARCHER: 'C' }, genes: [{ id: 'fire', level: 2 }, { id: 'guard', level: 2 }] });
const MOTHER = who('m', [30, 80, 40, 70, 60], { troopAptitude: { CAVALRY: 'C', ARCHER: 'C' }, genes: [{ id: 'guard', level: 1 }] });
const CHILD = who('c', [40, 85, 30, 40, 35], { troopAptitude: { CAVALRY: 'B', ARCHER: 'A' }, genes: [{ id: 'fire', level: 2 }, { id: 'guard', level: 3 }, { id: 'new', level: 1 }] });
const build = (child: GeneralConfig, f?: GeneralConfig, m?: GeneralConfig, level = 999) => buildLineageCompare(child, f, m, level, (g) => g.id ?? '');

export function createLineageCompareSuite(): TestSuite {
    const suite = new TestSuite('LineageCompare');

    suite.test('比占比決定像誰；缺一位父母不下結論', () => {
        assert.equals('mother', likeWhom(CHILD, FATHER, MOTHER));
        assert.equals('both', likeWhom(FATHER, FATHER, FATHER));
        assert.equals(null, likeWhom(CHILD, FATHER, undefined));
    });

    suite.test('超過兩人才標；沒有就指出離爹娘最近的一項；運氣未揭露不露值', () => {
        const d = build(CHILD, FATHER, MOTHER);
        assert.equals('int', d.surpass.join());
        assert.equals(5, d.stats[1].over);
        assert.equals(null, d.growing);
        const low = build(who('k', [10, 70, 10, 10, 10]), FATHER, MOTHER);
        assert.equals('int', low.growing);
        const luk = d.stats[d.stats.length - 1];
        assert.equals('luk,null,true', [luk.key, String(luk.child), String(luk.hidden?.child)].join());
    });

    suite.test('兵種：較高的那位傳；比出生規則高算後天練的', () => {
        const d = build(CHILD, FATHER, MOTHER);
        const [cav, arch] = d.troops;
        assert.equals('father,false,false', [cav.from, cav.over, cav.trained].join());
        assert.equals('both,true,true', [arch.from, arch.over, arch.trained].join());
        assert.equals(null, d.troops[3].from);
    });

    suite.test('因子來源用現在資料推測；少一位父母不說是隔代', () => {
        const d = build(CHILD, FATHER, MOTHER);
        assert.equals('father:false,both:true,other:false', d.factors.map((f) => `${f.from}:${f.starUp}`).join());
        assert.equals(null, build(CHILD, FATHER, undefined).factors[2].from);
    });

    suite.test('未發現的因子不露名字；未開獎整頁不露數值', () => {
        const hidden = build(who('h', [1, 1, 1, 1, 1], { genes: [{ id: 'x', level: 3, isLocked: true }] }), FATHER, MOTHER);
        assert.equals('null,null,null', [hidden.factors[0].name, hidden.factors[0].level, hidden.factors[0].from].map(String).join());
        const egg = build(who('e', [9, 9, 9, 9, 9], { status: 'Mystery' }), FATHER, MOTHER);
        assert.equals('true,0,0,0', [egg.mystery, egg.stats.length, egg.troops.length, egg.factors.length].join());
    });

    return suite;
}
