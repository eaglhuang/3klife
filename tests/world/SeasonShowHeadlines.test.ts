/**
 * SeasonShowHeadlines 單元測試（PROG-2-12210）
 * 1. 三則上限、S 優先且最多 2 則、其次 A、B
 * 2. 保底：無 S／A 時最大的 B 上榜；D 級永不上頭條
 * 3. C 級只有大傳聞才有資格，且最多 1 則；揭曉的重要傳聞可上榜
 * 4. 建議行動：依事件種類帶出行動與目標畫面；傳聞給派人查證；輸出為複本不污染設定
 * 5. 可重現與同分穩定排序
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from '../TestRunner';
import { selectHeadlines, HeadlineConfig } from '../../assets/scripts/core/world/SeasonShowHeadlines';
import { GradedEvent, RumorRecord, ShowGrade } from '../../assets/scripts/core/world/SeasonShowTypes';

const TUNING_PATH = path.join(__dirname, '..', '..', 'assets', 'resources', 'data', 'season-show-tuning.json');

function cfg(): HeadlineConfig {
    return JSON.parse(fs.readFileSync(TUNING_PATH, 'utf8')) as HeadlineConfig;
}

function ev(id: string, grade: ShowGrade, kind = 'war', magnitude = 0, extra: Record<string, unknown> = {}): GradedEvent {
    return { event: { id, kind, magnitude, ...extra }, grade, ruleId: 'test' };
}

function rumor(id: string, verdict: 'confirmed' | 'refuted'): RumorRecord {
    return {
        rumorId: id, season: 1, sourceEventId: 'x', distort: null, claimedText: 'k', claimedParams: {},
        resolveAtSeason: 2, verdict,
    };
}

export function createSeasonShowHeadlinesSuite(): TestSuite {
    const suite = new TestSuite('SeasonShowHeadlines');
    const C = cfg();

    suite.test('三則上限、S 優先且最多 2 則占位、再 A 再 B', () => {
        const list = selectHeadlines(C, { graded: [
            ev('b1', 'B', 'war', 9), ev('a1', 'A'), ev('s1', 'S', 'general_died', 1), ev('s2', 'S', 'city_captured', 5), ev('s3', 'S', 'disaster', 3),
        ] });
        assert.equals(3, list.length);
        assert.equals('s2', list[0].id);
        assert.equals('s3', list[1].id);
        assert.equals(2, list.filter((h) => h.grade === 'S').length);
        assert.equals('a1', list[2].id);
    });

    suite.test('保底：無 S／A 時最大的 B 上榜；D 級永不上頭條', () => {
        const list = selectHeadlines(C, { graded: [ev('d1', 'D', 'festival', 99), ev('b1', 'B', 'war', 1), ev('b2', 'B', 'alliance', 4)] });
        assert.equals('b2', list[0].id);
        assert.equals(2, list.length);
        assert.isTrue(list.every((h) => h.grade !== 'D'));
        assert.equals(0, selectHeadlines(C, { graded: [ev('d1', 'D')] }).length);
    });

    suite.test('C 級只有大傳聞有資格且最多 1 則；揭曉的重要傳聞可上榜', () => {
        const list = selectHeadlines(C, { graded: [
            ev('c1', 'C', 'war', 0), ev('c2', 'C', 'war', 5), ev('c3', 'C', 'war', 0, { isPublic: true }), ev('b1', 'B'),
        ] });
        assert.equals(2, list.length);
        assert.equals('b1', list[1].id === 'b1' ? 'b1' : list[0].id);
        assert.equals(1, list.filter((h) => h.grade === 'C').length);
        const withReveal = selectHeadlines(C, { graded: [ev('b1', 'B'), ev('b2', 'B')], revealed: [
            { record: rumor('r1', 'refuted'), importance: 3 }, { record: rumor('r2', 'confirmed'), importance: 0 },
        ] });
        assert.equals('reveal', withReveal[0].source);
        assert.equals('refuted', withReveal[0].verdict);
        assert.isFalse(withReveal.some((h) => h.id === 'r2'), '不重要的揭曉不上榜');
    });

    suite.test('建議行動：依事件種類；傳聞給派人查證；輸出為複本', () => {
        const list = selectHeadlines(C, { graded: [
            ev('s1', 'S', 'city_captured', 9, { cityId: 'xuchang' }), ev('s2', 'S', 'general_died', 8), ev('c1', 'C', 'war', 5),
        ] });
        assert.equals('defend', list[0].actions[0].id);
        assert.equals('expedition', list[0].actions[0].target);
        assert.equals('xuchang', list[0].cityId);
        assert.equals('mourn', list[1].actions[0].id);
        assert.equals('verify', list[2].actions[0].id);
        assert.equals('intelPurchase', list[2].actions[0].target);
        list[0].actions[0].id = 'hacked';
        assert.equals('defend', C.kindActions['city_captured'][0].id);
        assert.equals(0, selectHeadlines(C, { graded: [ev('b1', 'B', 'unknown_kind')] })[0].actions.length);
    });

    suite.test('同分穩定排序、輸入順序不影響結果', () => {
        const g = [ev('b3', 'B'), ev('b1', 'B'), ev('b2', 'B'), ev('b4', 'B')];
        const a = selectHeadlines(C, { graded: g }).map((h) => h.id).join(',');
        const b = selectHeadlines(C, { graded: g.slice().reverse() }).map((h) => h.id).join(',');
        assert.equals('b1,b2,b3', a);
        assert.equals(a, b);
    });

    return suite;
}
