/**
 * 店頭副標沒人時的字：不寫「店裡沒人」（與店主「正在搗藥」矛盾），改成「沒有熟人在店裡」，走翻譯請求檔。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';

const ROOT = path.join(__dirname, '..');
const KEY = 'life.shop_roster.no_acquaintance';
const ZH = '沒有熟人在店裡';

export function createShopRosterEmptyTextSuite(): TestSuite {
    const suite = new TestSuite('ShopRoster 店頭副標沒人時的字（R53）');

    suite.test('翻譯請求檔存在，鍵與繁中字正確，寬度預算 8', () => {
        const dir = path.join(ROOT, 'i18n-requests');
        const files = fs.readdirSync(dir).filter((f) => /^R53/.test(f) && f.endsWith('.json'));
        assert.equals(1, files.length, '應有一個 R53 請求檔');
        const doc = JSON.parse(fs.readFileSync(path.join(dir, files[0]), 'utf8')) as { requests: { key: string; zhTW: string; maxWidth: number }[] };
        const hit = doc.requests.find((r) => r.key === KEY);
        assert.isTrue(!!hit, '請求檔應含 ' + KEY);
        if (!hit) return;
        assert.equals(ZH, hit.zhTW, '繁中字');
        assert.equals(8, hit.maxWidth, '寬度預算');
    });

    suite.test('LifeProtoScene 副標沒人時改用新鍵（有繁中後備），不再用「店裡沒人」', () => {
        const src = fs.readFileSync(path.join(ROOT, 'assets/scripts/ui/life/cocos/LifeProtoScene.ts'), 'utf8');
        assert.isTrue(src.indexOf(`'${KEY}', '${ZH}'`) >= 0, '副標應改用 tr(新鍵, 繁中後備)');
        assert.isTrue(src.indexOf("'life.shop_roster.empty'") < 0, '舊鍵「店裡沒人」不應再被呼叫');
    });

    return suite;
}
