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

    suite.test('送禮窗入口都開 openLifeGiftWindow，不自己結算、不用舊窗', () => {
        const dir = path.join(__dirname, '..', 'assets', 'scripts', 'ui', 'life', 'cocos');
        for (const name of ['LifeProfilePage', 'LifeRadialMenuHost']) {
            const src = fs.readFileSync(path.join(dir, `${name}.ts`), 'utf8');
            assert.isTrue(src.indexOf('openLifeGiftWindow(') >= 0, `${name} 沒開新窗`);
            assert.isTrue(src.indexOf('GiftPickPanel') < 0, `${name} 還用舊窗`);
        }
        const bar = fs.readFileSync(path.join(dir, 'LifeRingGiftBar.ts'), 'utf8');
        assert.isTrue(bar.indexOf('onceGiftSender(') >= 0 && bar.indexOf('.giftLifeWork(') >= 0, '街上禮物列沿用同一套結算');
        for (const name of ['LifeProfilePage', 'LifeRadialMenuHost']) {
            assert.isTrue(fs.readFileSync(path.join(dir, `${name}.ts`), 'utf8').indexOf('.giftLifeWork(') < 0, `${name} 自己結算`);
        }
    });

    suite.test('內建「去做一件」：練完作品寫進存檔、送禮窗回到作品清單（storage 只管說明卡已看過）', () => {
        const dir = path.join(__dirname, '..', 'assets', 'scripts', 'ui', 'life', 'cocos');
        const gift = fs.readFileSync(path.join(dir, 'LifeGiftWindow.ts'), 'utf8');
        const panel = fs.readFileSync(path.join(dir, 'LifeSkillPracticePanel.ts'), 'utf8');
        // 送禮窗的作品清單來自存檔的作品帳本
        assert.isTrue(gift.indexOf('session.lifeWorks.allWorks()') >= 0, '作品清單沒接存檔');
        // 內建練習開生活技能練習面板，練完把窗子叫回來
        assert.isTrue(gift.indexOf('LifeSkillPracticePanel.open(') >= 0, '內建練習沒開練習面板');
        assert.isTrue(gift.indexOf('page.show();') >= 0 && gift.indexOf('page.hide();') >= 0, '練完沒回送禮窗');
        // 作品與經驗由練習面板寫回 session（與 storage 無關）
        assert.isTrue(panel.indexOf('session.addPracticeWork(') >= 0, '練習作品沒寫入 session');
        assert.isTrue(panel.indexOf('applyLifeSkillPractice(') >= 0, '練習經驗沒寫回 session');
    });

    return suite;
}
