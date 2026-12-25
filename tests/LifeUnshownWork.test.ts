/**
 * LifeUnshownWork.test.ts — 打工結果補看：只給一次、補看不再入帳
 */
import { assert, TestSuite } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';
import { holdUnshownWork, takeUnshownWork } from '../assets/scripts/ui/life/LifeUnshownWork';

export function createLifeUnshownWorkSuite(): TestSuite {
    const suite = new TestSuite('LifeUnshownWork（打工結果補看）');
    const work = { generalId: 'guan-yu', name: '關羽', result: {} as never };

    suite.test('只取得到一次；不在名下就丟掉', () => {
        holdUnshownWork(work);
        assert.isTrue(takeUnshownWork(['guan-yu']) === work);
        assert.isTrue(takeUnshownWork(['guan-yu']) === null);
        holdUnshownWork(work);
        assert.isTrue(takeUnshownWork([]) === null);
        assert.isTrue(takeUnshownWork(['guan-yu']) === null);
    });

    suite.test('補看只走顯示，不再呼叫打工入帳', () => {
        const src = fs.readFileSync(path.join(__dirname, '..', 'assets', 'scripts', 'ui', 'life', 'cocos', 'LifeProtoScene.ts'), 'utf8');
        const from = src.indexOf('private flushUnshownWork');
        const body = src.slice(from, src.indexOf('\n    private ', from + 20));
        assert.isTrue(from > 0 && body.indexOf('showWorkResult') > 0);
        assert.isTrue(!/workDesk|settleWork|\.work\(|purse/i.test(body));
    });

    suite.test('結果與補看共用領獎畫面；說話頁與領獎時找人鈕讓位', () => {
        const src = fs.readFileSync(path.join(__dirname, '..', 'assets', 'scripts', 'ui', 'life', 'cocos', 'LifeProtoScene.ts'), 'utf8');
        const from = src.indexOf('private showWorkResult');
        const body = src.slice(from, src.indexOf('private flushUnshownWork', from));
        assert.isTrue(body.indexOf('workWageNotice(') > 0 && body.indexOf('new RewardScreen(') > 0);
        assert.isTrue(!/workDesk|settleWork|\.work\(|purse/i.test(body));
        assert.isTrue(src.indexOf('this.findBlocked() || !!this.talk') > 0);
        assert.isTrue(src.indexOf('!!this.grabbedActor || !!this.workReward') > 0);
    });

    return suite;
}
