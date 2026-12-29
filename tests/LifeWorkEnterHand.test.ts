/**
 * 店門頁打工鈕：店裡沒有自家家臣時，字要說清缺什麼（要先派一位家臣進店），鈕灰階。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { workEnterText } from '../assets/scripts/ui/life/LifeWorkButtonPlan';

const ROOT = path.join(__dirname, '..');
const ZH = (k: string): string => ({
    'life.work.enter.need_hand': '打工賺錢 工錢{0}金\n要先派一位家臣進店',
    'life.work.errand.enter.need_hand': '打工賺錢 工錢{0}銀兩\n要先派一位家臣進店',
} as Record<string, string>)[k] ?? k;

export function createLifeWorkEnterHandSuite(): TestSuite {
    const suite = new TestSuite('LifeWorkEnterHand 打工鈕沒家臣時說清缺什麼、灰階');

    suite.test('沒家臣：一般打工店與行會雜差都改用「要先派一位家臣進店」', () => {
        assert.equals('打工賺錢 工錢4～18金\n要先派一位家臣進店', workEnterText('mkt_smithy', null, ZH));
        assert.equals('打工賺錢 工錢30銀兩\n要先派一位家臣進店', workEnterText('mkt_guild', null, ZH, 30));
    });

    suite.test('翻譯請求檔存在，新鍵與繁中字正確（仿既有格式）', () => {
        const dir = path.join(ROOT, 'i18n-requests');
        const files = fs.readdirSync(dir).filter((f) => /^R56-work-enter/.test(f) && f.endsWith('.json'));
        assert.equals(1, files.length, '應有一個 R56 打工鈕請求檔');
        const doc = JSON.parse(fs.readFileSync(path.join(dir, files[0]), 'utf8')) as { requests: { key: string; zhTW: string }[] };
        const keys = doc.requests.map((r) => r.key).sort();
        assert.equals('life.work.enter.need_hand,life.work.errand.enter.need_hand', keys.join(','));
        for (const r of doc.requests) assert.equals(ZH(r.key), r.zhTW, r.key);
    });

    suite.test('LifeProtoScene：沒家臣時打工鈕（進店那顆）灰階；ShopRoster 直排與分頁鈕吃 disabled', () => {
        const scene = fs.readFileSync(path.join(ROOT, 'assets/scripts/ui/life/cocos/LifeProtoScene.ts'), 'utf8');
        assert.isTrue(scene.indexOf('workNoHand') >= 0, '應有沒家臣旗標');
        const layout = fs.readFileSync(path.join(ROOT, 'assets/scripts/ui/coreux/ShopRosterLayout.ts'), 'utf8');
        assert.isTrue(layout.indexOf('disabled?: boolean') >= 0, 'ShopRosterDirect 應有 disabled');
        assert.isTrue(layout.indexOf('BtnRosterHero${i}') >= 0 && layout.indexOf('disabled: d.disabled') >= 0, '大按鈕應帶 disabled');
    });

    return suite;
}
