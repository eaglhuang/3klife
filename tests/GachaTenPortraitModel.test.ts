/**
 * GachaTenPortraitModel.test.ts — subtitle, plain (silver) batches and the two confirm cards.
 */
import { gachaTenSubtitle, isPlainBatch, leaveConfirm, rerollConfirm } from '../assets/scripts/core/systems/GachaTenPortraitModel';
import { Node, UITransform } from 'cc';
import { PremiumButton } from '../assets/scripts/ui/components/PremiumButton';
import { dressLayoutButton, openTenConfirm } from '../assets/scripts/ui/core/GachaTenPortraitFx';
import { TestSuite, assert } from './TestRunner';

/** The shared cc stub has no drawing or layout calls; add them for one test and put the prototypes back */
export function fakeDrawing(): () => void {
    const cc = require('cc');
    const added: Array<[object, string]> = [];
    const add = (proto: object, names: string[]): void => {
        for (const name of names) {
            if (name in proto) continue;
            Reflect.set(proto, name, () => undefined);
            added.push([proto, name]);
        }
    };
    add(cc.Node.prototype, ['setPosition', 'setSiblingIndex', 'destroy']);
    add(cc.Graphics.prototype, ['roundRect', 'circle', 'moveTo', 'lineTo', 'stroke', 'close']);
    add(cc.Node.prototype, ['addChild']);
    const addChild = cc.Node.prototype.addChild;
    cc.Node.prototype.addChild = function (this: Node, node: Node): void { Reflect.set(node, 'parent', this); this.children.push(node); };
    return () => {
        cc.Node.prototype.addChild = addChild;
        added.forEach(([proto, name]) => Reflect.deleteProperty(proto, name));
    };
}

export function createGachaTenPortraitModelSuite(): TestSuite {
    const suite = new TestSuite('GachaTenPortraitModel');

    suite.test('an R or N batch is silver and never says "top"', () => {
        for (const label of ['R', 'N', '']) assert.isTrue(isPlainBatch(label));
        for (const label of ['SR', 'SSR', 'UR']) assert.isFalse(isPlainBatch(label));
        assert.equals('十連全收結果', gachaTenSubtitle(undefined, 10, 'R'));
        assert.equals('十連全收結果・最高 SSR', gachaTenSubtitle((key) => key, 10, 'SSR'));
        assert.equals('召喚結果', gachaTenSubtitle(undefined, 1, 'N'));
    });

    suite.test('confirm cards name what is lost; the paid leave card has no reroll warning', () => {
        const reroll = rerollConfirm(undefined, 10, 'SSR', '趙雲');
        assert.equals('包含 SSR 趙雲，換掉後無法找回', reroll.warning);
        assert.equals('不重轉', reroll.no.button.zhTW);
        assert.equals('ui.gacha.ten.reroll_yes', reroll.yes.button.key);
        assert.equals('', leaveConfirm(undefined, 10, false).warning);
        assert.isTrue(leaveConfirm(undefined, 10, true).warning.length > 0);
    });

    suite.test('every button gets key plus fallback, never a bare string (bare strings crashed tr)', () => {
        const captured: Array<{ text?: { key?: unknown; zhTW?: unknown } }> = [];
        const attach = PremiumButton.attach;
        const restore = fakeDrawing();
        PremiumButton.attach = (_node, options) => { captured.push(options); return undefined as unknown as PremiumButton; };
        try {
            for (const model of [rerollConfirm(undefined, 10, 'SSR', 'x'), leaveConfirm(undefined, 10, true)]) {
                openTenConfirm(new Node('screen'), { model, face: Promise.resolve(null), onYes: () => undefined });
            }
            const plate = new Node('button');
            plate.addComponent(UITransform);
            dressLayoutButton(plate, 'primary', '確定', null);
        } finally {
            PremiumButton.attach = attach;
            restore();
        }
        assert.equals(5, captured.length);
        for (const { text } of captured) assert.isTrue(typeof text?.key === 'string' && typeof text?.zhTW === 'string' && text.zhTW !== '');
    });

    suite.test('confirm cards: each button closes the card once, only the yes side acts', () => {
        const clicks: Array<() => void> = [];
        const attach = PremiumButton.attach;
        const restore = fakeDrawing();
        PremiumButton.attach = (_node, options) => { clicks.push(options.onClick!); return undefined as unknown as PremiumButton; };
        try {
            for (const model of [rerollConfirm(undefined, 10, 'SSR', 'x'), leaveConfirm(undefined, 10, true)]) {
                for (const yes of [false, true]) {
                    clicks.length = 0;
                    let acted = 0;
                    let closed = 0;
                    const root = openTenConfirm(new Node('screen'), { model, face: Promise.resolve(null), onYes: () => { acted++; } });
                    root.destroy = () => { closed++; return true; };
                    const click = clicks[yes ? 1 : 0];
                    click();
                    click();
                    assert.equals(1, closed);
                    assert.equals(yes ? 1 : 0, acted);
                }
            }
        } finally {
            PremiumButton.attach = attach;
            restore();
        }
    });

    suite.test('confirm cards: tapping anywhere on a side answers like its button', () => {
        const attach = PremiumButton.attach;
        const restore = fakeDrawing();
        const on = Node.prototype.on;
        const taps: Array<() => void> = [];
        PremiumButton.attach = () => undefined as unknown as PremiumButton;
        Reflect.set(Node.prototype, 'on', function (this: Node, type: string, callback: () => void): void {
            if (type === Node.EventType.TOUCH_END) taps.push(callback);
        });
        try {
            for (const side of [0, 1]) {
                taps.length = 0;
                let acted = 0;
                let closed = 0;
                const model = leaveConfirm(undefined, 10, true);
                const root = openTenConfirm(new Node('screen'), { model, face: Promise.resolve(null), onYes: () => { acted++; } });
                root.destroy = () => { closed++; return true; };
                assert.equals(2, taps.length);
                taps[side]();
                taps[side]();
                assert.equals(1, closed);
                assert.equals(side, acted);
            }
        } finally {
            Reflect.set(Node.prototype, 'on', on);
            PremiumButton.attach = attach;
            restore();
        }
    });

    return suite;
}
