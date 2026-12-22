/** 季末演出「易主動態」（PROG-2-12620）：旗標、原主文字、整州換主判定、漸變。 */
import { assert, TestSuite } from '../TestRunner';
import { buildParade, PARADE_TEXTS, type ParadeInput } from '../../assets/scripts/core/world/SeasonParade';
import { crossFade, ownerChangeFxOn, provinceFlipOf } from '../../assets/scripts/core/world/OwnerChangeFx';
import type { GradedEvent } from '../../assets/scripts/core/world/SeasonShowTypes';
import tuning from '../../assets/resources/data/season-show-tuning.json';

function ev(id: string, kind: string, cityId: string, actorIds: string[], grade: GradedEvent['grade'] = 'B'): GradedEvent {
    return { event: { id, kind, cityId, actorIds, magnitude: 1 }, grade, ruleId: 't' };
}

function input(events: GradedEvent[], on: boolean): ParadeInput {
    return {
        events,
        pos: () => ({ x: 0, y: 0 }),
        cityOwner: new Map(),
        cityName: (id) => id,
        lordName: (l) => l,
        text: (k) => PARADE_TEXTS[k] ?? k,
        ...(on ? { ownerChange: { isKnown: (l: string) => l !== 'nobody' } } : {}),
    };
}

export function createOwnerChangeFxSuite(): TestSuite {
    const suite = new TestSuite('OwnerChangeFx');
    const events = [
        ev('1', 'city_captured', 'ye', ['wei', 'yuan']),
        ev('2', 'defection', 'wan', ['wei', 'liubiao']),
        ev('3', 'city_captured', 'ye', ['shu', 'wei']),
        ev('4', 'alliance', 'ye', ['wei', 'shu']),
    ];

    suite.test('旗標正式開啟；設定關閉時網址 ownerChangeFx=1 可開', () => {
        assert.isTrue(ownerChangeFxOn(tuning, ''));
        const off = { ...tuning, ownerChangeFx: false };
        assert.isFalse(ownerChangeFxOn(off, ''));
        assert.isTrue(ownerChangeFxOn(off, '?a=1&ownerChangeFx=1'));
        assert.isFalse(ownerChangeFxOn(off, '?ownerChangeFx=10'));
        assert.isTrue(ownerChangeFxOn({ ownerChangeFx: true }, ''));
    });

    suite.test('開啟後寫出原主，並算出本季易主的不重複城數', () => {
        const p = buildParade(input(events, true), {});
        const text = (id: string): string => p.items.find((i) => i.eventId === id)!.text;
        assert.equals('wei從yuan手中拿下ye', text('1'));
        assert.equals('wan離開liubiao，倒向wei', text('2'));
        assert.equals('wei與shu結盟，成了盟友', text('4'));
        assert.equals(2, p.ownerChanges);
    });

    suite.test('不知道原主、或叫不出名字時用原本的句子', () => {
        const p = buildParade(input([
            ev('a', 'city_captured', 'ye', ['wei']), ev('b', 'defection', 'wan', ['wei', 'nobody']),
        ], true), {});
        assert.equals('wei攻打ye，拿下了', p.items.find((i) => i.eventId === 'a')!.text);
        assert.equals('wan倒向wei', p.items.find((i) => i.eventId === 'b')!.text);
    });

    suite.test('關閉時文字照舊，也沒有易主城數欄位', () => {
        const p = buildParade(input(events, false), {});
        assert.equals('wei攻打ye，拿下了', p.items.find((i) => i.eventId === '1')!.text);
        assert.isFalse('ownerChanges' in p);
    });

    suite.test('州底色換了勢力才算整州易主；原本無主時 from 為 null', () => {
        const byColor = new Map([['#AA0000', 'wei'], ['#00AA00', 'shu']]);
        assert.equals('wei>shu', ((f) => `${f?.from}>${f?.to}`)(provinceFlipOf('p', '#aa0000', '#00aa00', byColor)));
        assert.equals(null, provinceFlipOf('p', '#aa0000', '#AA0000', byColor));
        assert.equals(null, provinceFlipOf('p', undefined, '#00aa00', byColor)!.from);
        assert.equals(null, provinceFlipOf('p', '#aa0000', '#123456', byColor));
    });

    suite.test('漸變：從舊色全亮到新色全亮，兩層加起來固定', () => {
        const a = crossFade(0);
        const m = crossFade(0.45);
        const z = crossFade(5);
        assert.equals('0,255,false', `${a.next},${a.prev},${a.done}`);
        assert.equals(255, m.next + m.prev);
        assert.equals('255,0,true', `${z.next},${z.prev},${z.done}`);
    });

    return suite;
}
