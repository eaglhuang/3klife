/**
 * 泡泡避讓按鈕的範圍（AvatarTalkBubble 的 avoidRects）：寬的按鈕（如「進去」）也要算進避讓範圍，
 * 只排除高度過高的大面積容器。
 */
import { assert, TestSuite } from './TestRunner';
import { talkAvoidCap } from '../assets/scripts/core/systems/AvatarTalk';

function fits(w: number, h: number, cw: number, ch: number): boolean {
    const cap = talkAvoidCap(cw, ch);
    return w > 0 && h > 0 && w <= cap.maxW && h <= cap.maxH;
}

export function createAvatarTalkAvoidSuite(): TestSuite {
    const suite = new TestSuite('AvatarTalk 泡泡避讓寬按鈕');

    suite.test('1280×720：寬 630 的「進去」鈕要避讓', () => {
        assert.isTrue(fits(630, 90, 1280, 720), '寬按鈕被排除，泡泡會壓在「進去」上');
    });

    suite.test('390×844 與 820×1180：整排寬按鈕要避讓', () => {
        assert.isTrue(fits(366, 48, 390, 844), '直式寬按鈕應避讓');
        assert.isTrue(fits(760, 110, 820, 1180), '平板寬按鈕應避讓');
    });

    suite.test('大面積容器（高過畫面 45%）仍不避讓', () => {
        assert.isFalse(fits(1280, 720, 1280, 720), '整面背景不該當避讓範圍');
        assert.isFalse(fits(1280, 400, 1280, 720), '高面板不該當避讓範圍');
    });

    return suite;
}
