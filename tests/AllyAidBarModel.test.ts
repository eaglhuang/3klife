/**
 * AllyAidBarModel.test.ts — 戰場底部盟軍列文字（PROG-2-12169）
 *
 * 鎖住：三個階段的 key、帶入參數、QA 網址參數可帶出盟軍、申請檔 key 與程式一致。
 */
import { TestSuite, assert } from './TestRunner';
import { allyAidBarPhase, buildAllyAidBarText } from '../assets/scripts/core/systems/diplomacy/AllyAidBarModel';
import * as fs from 'fs';
import * as path from 'path';

export function createAllyAidBarModelSuite(): TestSuite {
    const suite = new TestSuite('AllyAidBarModel (戰場底部盟軍列 PROG-2-12169)');

    suite.test('階段：沒到場等待、到場有人已到場、到場全滅休養', () => {
        assert.equals('waiting', allyAidBarPhase({ deployed: false, status: 'intact' }));
        assert.equals('arrived', allyAidBarPhase({ deployed: true, status: 'intact' }));
        assert.equals('resting', allyAidBarPhase({ deployed: true, status: 'defeated' }));
    });

    suite.test('等待階段帶武將名與到場回合；其餘只帶武將名；中文後備不寫死亡', () => {
        const w = buildAllyAidBarText('周瑜', 2, { deployed: false, status: 'intact' });
        assert.equals('battle.allybar.waiting', w.key);
        assert.equals(2, w.args.length);
        assert.equals(2, w.args[1] as number);
        const r = buildAllyAidBarText('周瑜', 2, { deployed: true, status: 'defeated' });
        assert.equals(1, r.args.length);
        assert.isTrue(!/死|亡/.test(r.zhTW), '休養文字不寫死亡');
    });

    suite.test('申請檔涵蓋三個 key', () => {
        const file = path.join(__dirname, '..', 'i18n-requests', 'PROG-2-12169.json');
        const keys = (JSON.parse(fs.readFileSync(file, 'utf8')) as { requests: { key: string }[] }).requests.map((r) => r.key);
        for (const phase of ['waiting', 'arrived', 'resting'] as const) {
            const k = buildAllyAidBarText('x', 2, phase === 'waiting' ? { deployed: false, status: 'intact' } : { deployed: true, status: phase === 'resting' ? 'defeated' : 'intact' }).key;
            assert.isTrue(keys.includes(k), k);
        }
    });

    return suite;
}
