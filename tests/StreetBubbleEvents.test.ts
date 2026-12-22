/**
 * StreetBubbleEvents.test.ts — 街上頭上泡泡事件 payload 的純邏輯（抓起／丟下反應）
 */
import { TestSuite, assert } from './TestRunner';
import { buildLineBubblePayload, shouldDrawFallbackBubble, STREET_LINE_BUBBLE_EVENT, STREET_REACTION_SFX } from '../assets/scripts/ui/life/StreetBubbleEvents';

export function createStreetBubbleEventsSuite(): TestSuite {
    const suite = new TestSuite('StreetBubbleEvents 街上頭上泡泡事件');

    suite.test('事件名與音效 key 為固定字串', () => {
        assert.equals('STREET_LINE_BUBBLE', STREET_LINE_BUBBLE_EVENT);
        assert.equals('life.street.reaction', STREET_REACTION_SFX);
    });

    suite.test('正常 payload 會去頭尾空白並帶上 sfx', () => {
        const p = buildLineBubblePayload(' zhang_fei ', '  進去看看。 ', { sfx: STREET_REACTION_SFX });
        assert.equals('zhang_fei', p?.actorId as string);
        assert.equals('進去看看。', p?.text as string);
        assert.equals(STREET_REACTION_SFX, p?.sfx as string);
        assert.equals(undefined, p?.icon);
    });

    suite.test('沒有 actorId 或沒有文字就回傳 null', () => {
        assert.equals(null, buildLineBubblePayload('', '你好'));
        assert.equals(null, buildLineBubblePayload('cao_cao', '   '));
        assert.equals(null, buildLineBubblePayload('cao_cao', undefined));
    });

    suite.test('沒給 opts 時不帶 sfx／icon 欄位', () => {
        const p = buildLineBubblePayload('cao_cao', '放在這兒了。');
        assert.equals(false, p !== null && 'sfx' in p);
        assert.equals(false, p !== null && 'icon' in p);
    });

    suite.test('街上沒開（沒有接收者）且有字時要自己畫備援泡泡', () => {
        const p = buildLineBubblePayload('cao_cao', '放在這兒了。');
        assert.equals(true, shouldDrawFallbackBubble(false, p));
    });

    suite.test('街上有接收者時不重複畫備援泡泡', () => {
        const p = buildLineBubblePayload('cao_cao', '放在這兒了。');
        assert.equals(false, shouldDrawFallbackBubble(true, p));
    });

    suite.test('沒有 payload（無字）時不畫備援泡泡', () => {
        assert.equals(false, shouldDrawFallbackBubble(false, null));
        assert.equals(false, shouldDrawFallbackBubble(true, null));
    });

    return suite;
}
