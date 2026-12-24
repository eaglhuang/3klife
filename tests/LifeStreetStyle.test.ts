/** LifeStreetStyle — 大街第二層版面的開關與尺寸 */
import { TestSuite, assert } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';
import { bigHeadSize, lifeStreetStyle, longStreetFit, longStreetWorldWidth } from '../assets/scripts/ui/life/LifeStreetStyle';

export function createLifeStreetStyleSuite(): TestSuite {
    const suite = new TestSuite('LifeStreetStyle / 大街第二層版面');

    suite.test('預設新版', () => assert.isTrue(lifeStreetStyle.bigHead));

    suite.test('直 412、橫 892 都鋪滿且看得到整條長街', () => {
        for (const [w, h] of [[412, 892], [892, 412]]) {
            const ww = longStreetWorldWidth(w, h);
            const fit = longStreetFit(ww, h);
            assert.isTrue(ww >= w);
            assert.isTrue(2048 * fit.k >= ww - 0.01);
            assert.isTrue(768 * fit.k >= h - 0.01);
        }
    });

    suite.test('大頭有下限、近大遠小', () => {
        assert.isTrue(bigHeadSize(412, false, 47) >= 45);
        assert.isTrue(bigHeadSize(412, false, 142) > bigHeadSize(412, false, 90));
    });

    suite.test('場景接線：舊版走格圖與全身圖只在開關關掉時使用', () => {
        const src = fs.readFileSync(path.join(__dirname, '..', 'assets/scripts/ui/life/cocos/LifeProtoScene.ts'), 'utf8');
        assert.isTrue(src.indexOf('this.isBigHeadStreet() ? null : this.walkSheetOf(a.id)') >= 0);
        assert.isTrue(src.indexOf('return !!this.opts.visit && lifeStreetStyle.bigHead;') >= 0);
    });

    return suite;
}
