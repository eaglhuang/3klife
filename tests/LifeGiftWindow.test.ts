/**
 * LifeGiftWindow.test.ts — 送禮只結算一次；聊天頁、人生檔案、大街圓鈕開同一個送禮窗
 */
import { assert, TestSuite } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';
import { onceGiftSender, settleLifeGift, type LifeGiftPort, type LifeGiftResult } from '../assets/scripts/ui/life/LifeGiftSettle';

const port = (calls: string[], res: { delta: number; level: string; reactionTag: string | null } | null, line: string | null = null): LifeGiftPort => ({
    gift: async (id, uid) => { calls.push(`gift:${id}:${uid}`); return res; },
    reaction: async () => line,
    t: (key, ...args) => [key, ...args].join(':'),
});

export function createLifeGiftWindowSuite(): TestSuite {
    const suite = new TestSuite('LifeGiftWindow（共用送禮窗）');

    suite.test('連點送出只結算一次：先收畫面再入帳', async () => {
        const calls: string[] = [];
        const got: LifeGiftResult[] = [];
        const send = onceGiftSender(port(calls, { delta: 5, level: 'x', reactionTag: null }), 'g1', () => calls.push('sent'), (r) => got.push(r));
        await Promise.all([send('w1'), send('w1'), send('w2')]);
        assert.equals(calls.join(','), 'sent,gift:g1:w1');
        assert.equals(got.length, 1);
        assert.equals(got[0].line, 'ui.gift.result:5');
    });

    suite.test('回話：送不成說失敗；有反應台詞用台詞', async () => {
        const fail = await settleLifeGift(port([], null), 'g1', 'w1');
        assert.isTrue(!fail.ok && fail.line === 'ui.gift.failed');
        const hit = await settleLifeGift(port([], { delta: 3, level: 'x', reactionTag: 'tag_wine' }, '好酒'), 'g1', 'w1');
        assert.equals(hit.line, '好酒');
    });

    suite.test('三個入口都開 openLifeGiftWindow，不自己結算、不用舊窗', () => {
        const dir = path.join(__dirname, '..', 'assets', 'scripts', 'ui', 'life', 'cocos');
        for (const name of ['LifeProtoScene', 'LifeProfilePage', 'LifeRadialMenuHost']) {
            const src = fs.readFileSync(path.join(dir, `${name}.ts`), 'utf8');
            assert.isTrue(src.indexOf('openLifeGiftWindow(') >= 0, `${name} 沒開新窗`);
            assert.isTrue(src.indexOf('GiftPickPanel') < 0 || name === 'LifeProtoScene', `${name} 還用舊窗`);
        }
        for (const name of ['LifeProfilePage', 'LifeRadialMenuHost']) {
            assert.isTrue(fs.readFileSync(path.join(dir, `${name}.ts`), 'utf8').indexOf('.giftLifeWork(') < 0, `${name} 自己結算`);
        }
    });

    return suite;
}
