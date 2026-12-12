/**
 * SeasonShowGrading 單元測試（PROG-2-12208）
 * 1. 真實資料檔可解析；壞資料丟錯
 * 2. 各級規則：S（玩家、領地、圈內生死、持貨物價）、A（耳目城／州、盟友宿敵）、B、C、D
 * 3. 保底：無 S／A 時由 B 取規模最大者升 A；已有 S／A 不動；無 B 不升
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from '../TestRunner';
import { GradingContext, gradeEvent, gradeSeasonEvents, parseGradingRules } from '../../assets/scripts/core/world/SeasonShowGrading';
import type { PlayerHoldings, ShowEventInput } from '../../assets/scripts/core/world/SeasonShowTypes';

const DATA = path.join(__dirname, '..', '..', 'assets', 'resources', 'data', 'season-show-grading.json');
const rules = () => parseGradingRules(JSON.parse(fs.readFileSync(DATA, 'utf8')));

const holdings: PlayerHoldings = {
    ownedCityIds: ['luoyang'],
    circleGeneralIds: ['g-guan'],
    retainerCityIds: ['xuchang'],
    shopCityIds: ['chengdu'],
    allyLordIds: ['lord-liu'],
    rivalLordIds: ['lord-cao'],
    heldGoodsIds: ['grain'],
};
const ctx: GradingContext = {
    holdings,
    provinceOfCity: (c) => ({ chengdu: 'yi', mianzhu: 'yi', xuchang: 'yu' } as Record<string, string>)[c],
};
const ev = (id: string, kind: string, extra: Partial<ShowEventInput> = {}): ShowEventInput => ({ id, kind, ...extra });

export function createSeasonShowGradingSuite(): TestSuite {
    const suite = new TestSuite('SeasonShowGrading');

    suite.test('真實資料可解析，壞資料丟錯', () => {
        assert.greaterOrEqual(5, rules().rules.length);
        assert.throws(() => parseGradingRules(null));
        assert.throws(() => parseGradingRules({ grading: { defaultGrade: 'X', rules: [] } }));
        assert.throws(() => parseGradingRules({ grading: { defaultGrade: 'C', rules: [{ id: 'a', grade: 'S', when: { bogus: 1 } }] } }));
        assert.throws(() => parseGradingRules({ grading: { defaultGrade: 'C', rules: [
            { id: 'a', grade: 'S', when: {} }, { id: 'a', grade: 'A', when: {} }] } }));
    });

    suite.test('S 級：involvesPlayer、玩家領地、圈內陣亡被俘、持貨物價', () => {
        const r = rules();
        assert.equals('S', gradeEvent(ev('1', 'diplomacy', { involvesPlayer: true, needsChoice: true }), r, ctx).grade);
        assert.equals('S', gradeEvent(ev('2', 'war', { cityId: 'luoyang' }), r, ctx).grade);
        assert.equals('S', gradeEvent(ev('3', 'general_died', { cityId: 'far', subjectIds: ['g-guan'] }), r, ctx).grade);
        assert.equals('S', gradeEvent(ev('4', 'general_captured', { subjectIds: ['g-guan'] }), r, ctx).grade);
        assert.equals('S', gradeEvent(ev('5', 'price_surge', { goodsId: 'grain' }), r, ctx).grade);
        assert.notEquals('S', gradeEvent(ev('6', 'price_surge', { goodsId: 'silk' }), r, ctx).grade);
        assert.notEquals('S', gradeEvent(ev('7', 'general_died', { subjectIds: ['g-stranger'] }), r, ctx).grade);
    });

    suite.test('A 級：耳目城、耳目所在州、盟友與宿敵動作', () => {
        const r = rules();
        assert.equals('A', gradeEvent(ev('1', 'raid', { cityId: 'xuchang' }), r, ctx).grade);
        assert.equals('A', gradeEvent(ev('2', 'caravan_robbed', { cityId: 'mianzhu', provinceId: 'yi' }), r, ctx).grade);
        assert.equals('A', gradeEvent(ev('3', 'war', { cityId: 'far', actorIds: ['lord-liu'] }), r, ctx).grade);
        assert.equals('A', gradeEvent(ev('4', 'alliance', { actorIds: ['lord-cao'] }), r, ctx).grade);
        // 無州映射時，同州不算
        assert.equals('C', gradeEvent(ev('5', 'caravan_robbed', { cityId: 'mianzhu', provinceId: 'yi' }), r, { holdings }).grade);
    });

    suite.test('B／C／D 級', () => {
        const r = rules();
        assert.equals('B', gradeEvent(ev('1', 'war', { cityId: 'far' }), r, ctx).grade);
        assert.equals('B', gradeEvent(ev('2', 'marriage'), r, ctx).grade);
        assert.equals('B', gradeEvent(ev('3', 'unrest', { magnitude: 5 }), r, ctx).grade);
        assert.equals('C', gradeEvent(ev('4', 'unrest', { magnitude: 1 }), r, ctx).grade);
        assert.equals('C', gradeEvent(ev('5', 'envoy', { cityId: 'far' }), r, ctx).grade);
        assert.equals('D', gradeEvent(ev('6', 'festival', { cityId: 'far' }), r, ctx).grade);
        assert.equals('A', gradeEvent(ev('7', 'festival', { cityId: 'xuchang' }), r, ctx).grade);
    });

    suite.test('保底：無 S／A 時 B 取規模最大者升 A，規模相同取 id 小者', () => {
        const r = rules();
        const out = gradeSeasonEvents([
            ev('b1', 'war', { magnitude: 2 }), ev('b2', 'truce', { magnitude: 7 }), ev('b3', 'alliance', { magnitude: 7 }),
            ev('c1', 'envoy'),
        ], r, ctx);
        assert.equals('B', out[0].grade);
        assert.equals('A', out[1].grade);
        assert.isTrue(out[1].promoted === true);
        assert.equals('B', out[2].grade);
        assert.equals('C', out[3].grade);
    });

    suite.test('保底：已有 S／A 不動；無 B 不升；空陣列安全', () => {
        const r = rules();
        const withS = gradeSeasonEvents([ev('s', 'war', { cityId: 'luoyang' }), ev('b', 'war', { magnitude: 9 })], r, ctx);
        assert.equals('B', withS[1].grade);
        assert.isTrue(!withS[1].promoted);
        const noB = gradeSeasonEvents([ev('c', 'envoy'), ev('d', 'festival')], r, ctx);
        assert.equals('C', noB[0].grade);
        assert.equals('D', noB[1].grade);
        assert.lengthEquals(0, gradeSeasonEvents([], r, ctx));
    });

    return suite;
}
