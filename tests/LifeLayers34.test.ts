/** LifeLayers34 — 生活圈第三、四層：挑句參數表與店內各做不同事 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { lineWeights, pickLifeLine, type LinePickRules, type PickedLine } from '../assets/scripts/core/life/LifeLinePicker';
import { normalizeLifeTheaterData, playableTheaters } from '../assets/scripts/core/life/LifeTheater';
import { assignVenueDoings, venueDoingIcon } from '../assets/scripts/ui/life/LifeVenueDoings';

const RULES = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'assets', 'resources', 'data', 'life-line-pick-rules.json'), 'utf8')) as LinePickRules;

export function createLifeLayers34Suite(): TestSuite {
    const suite = new TestSuite('LifeLayers34（店內動作與挑句）');
    suite.test('沒有的參數忽略；任務句只在最近大事相符時出現', () => {
        const kinds = lineWeights(RULES, { weather: undefined }).map((w) => w.kind).sort().join();
        assert.equals(kinds, 'greet,request');
        assert.isTrue(lineWeights(RULES, { recent: ['work'] }).some((w) => w.kind === 'mission_done'));
    });
    suite.test('同一人不連續重複；沒有句子回 null', () => {
        const only = (): { text: string; lineId: string } => ({ text: '好', lineId: 'a' });
        const last: PickedLine = { kind: 'greet', lineId: 'a', text: '好' };
        assert.equals(pickLifeLine(RULES, {}, only, last), null);
        assert.equals(pickLifeLine(RULES, {}, () => null, null), null);
        assert.equals(pickLifeLine(RULES, {}, only, null)?.text, '好');
    });
    suite.test('店內閒著的人各做不同事，行程動作保留，下棋成對', () => {
        const d = assignVenueDoings('mkt_teahouse', ['a', 'b', 'c', 'd'], { a: 'chat' }, () => true);
        assert.equals(d.a, 'chat');
        assert.equals(d.b, 'chess');
        assert.equals(d.c, 'chess');
        assert.equals(d.d, 'eat');
        const solo = assignVenueDoings('mkt_teahouse', ['a', 'b'], { a: 'chat' }, () => true);
        assert.equals(solo.b, 'eat');
        for (const k of Object.keys(d)) assert.isTrue(!!venueDoingIcon('mkt_teahouse', d[k]));
    });
    suite.test('短劇台詞：30 齣三拍三結局齊全（上不上場另由關係決定）', () => {
        const read = (f: string): any => JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'assets', 'resources', 'data', f), 'utf8'));
        const lines = read('life-theater-lines.json').lines;
        const ready = playableTheaters(normalizeLifeTheaterData(read('life-theater-30.json')), (k) => !!lines[k]?.['zh-TW']);
        assert.equals(30, ready.length);
        assert.isTrue(ready.every((t) => t.endings.every((e) => !!lines[e.textKey]?.['zh-TW'])), '三個結局都要有台詞');
    });
    return suite;
}
