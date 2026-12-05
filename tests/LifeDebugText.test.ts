/**
 * LifeDebugText.test.ts — 生活層玩家可見字樣：除錯列預設隱藏、施工字樣改白話（PROG-2-10784）
 * 鎖住：lifeDebug=1 才開除錯介面（純邏輯）；LifeProtoScene 除錯列有閘門；
 * 四語系「施工中」改為白話「尚未開放」類說明，不含施工／工事／AI／系統字樣。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { isLifeDebugUi } from '../assets/scripts/ui/life/LifeDebugGate';

const ROOT = path.resolve(__dirname, '..');
const readText = (rel: string): string => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const readI18n = (locale: string): Record<string, string> =>
    JSON.parse(readText(`assets/resources/i18n/${locale}.json`)) as Record<string, string>;
const LOCALES = ['zh-TW', 'zh-CN', 'en', 'ja'];
const BANNED = ['施工', '工事', '還在蓋', '还在盖', 'construction', 'AI', '系統', '系统'];

export function createLifeDebugTextSuite(): TestSuite {
    const suite = new TestSuite('LifeDebugText (PROG-2-10784)');

    suite.test('lifeDebug=1 才開除錯介面；其他參數或沒有參數一律關閉', () => {
        assert.isTrue(isLifeDebugUi('?lifeDebug=1'));
        assert.isTrue(isLifeDebugUi('?lifeProto=street&lifeDebug=1'));
        assert.isFalse(isLifeDebugUi('?lifeDebug=0'));
        assert.isFalse(isLifeDebugUi('?lifeProto=open'));
        assert.isFalse(isLifeDebugUi(''));
        assert.isFalse(isLifeDebugUi(null));
        assert.isFalse(isLifeDebugUi(undefined));
    });

    suite.test('LifeProtoScene 的除錯列（時段／季節按鈕、統計行）有閘門，預設隱藏', () => {
        const src = readText('assets/scripts/ui/life/cocos/LifeProtoScene.ts');
        assert.isTrue(src.includes("from '../LifeDebugGate'"));
        assert.isTrue(src.includes('isLifeDebugUi('));
        assert.isTrue(src.includes('a.box.active = this.debugUi'));
        assert.isTrue(src.includes('b.box.active = this.debugUi'));
        assert.isTrue(src.includes('sbox.active = this.debugUi'));
        assert.isTrue(src.includes('if (this.debugUi && this.statsAcc > 0.4)'));
    });

    suite.test('四語系的施工字樣已改為白話說明，且不含禁用字', () => {
        for (const locale of LOCALES) {
            const dict = readI18n(locale);
            const tag = dict['life.scene.underConstruction'];
            const hint = dict['life.scene.placeholderHint'];
            assert.isTrue(typeof tag === 'string' && tag.length > 0, `${locale} underConstruction 缺字`);
            assert.isTrue(typeof hint === 'string' && hint.length > 0, `${locale} placeholderHint 缺字`);
            for (const word of BANNED) {
                assert.isFalse(tag.includes(word), `${locale} underConstruction 含 ${word}`);
                assert.isFalse(hint.includes(word), `${locale} placeholderHint 含 ${word}`);
            }
        }
    });

    suite.test('四語系的除錯統計鍵仍存在（僅除錯模式顯示）', () => {
        for (const locale of LOCALES) {
            const dict = readI18n(locale);
            assert.isTrue(typeof dict['life.proto.stats'] === 'string', `${locale} life.proto.stats 缺字`);
        }
    });

    return suite;
}
