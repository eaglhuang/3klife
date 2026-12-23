/** LifeNewKeysFallback — 新翻譯鍵未入庫時顯示中文備用字、不顯示鍵名；鍵存在時用翻譯（真的 I18nSystem，本機讀檔） */
import { assert, TestSuite } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';
import { I18nSystem } from '../assets/scripts/core/systems/I18nSystem';
import { practiceExpHint, workshopToast, listenToast, type PracticeOutcomeLike } from '../assets/scripts/ui/life/cocos/LifePracticeHint';
import { closedTagRect } from '../assets/scripts/ui/life/BuildingSignModel';

const ROOT = path.resolve(__dirname, '..');
const LANGS = ['zh-TW', 'zh-CN', 'en', 'ja'] as const;
const NEW_KEYS = ['life.sign.closed_tag', 'life.work.exp_gain', 'life.work.quota_full', 'life.work.no_exp', 'life.workshop.done_gold'];
const readLocale = (lang: string): Record<string, string> =>
    JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/resources/i18n', `${lang}.json`), 'utf8'));

/** 真的 I18nSystem，只把 loadJson 換成讀本機檔（同 BattleI18nB0） */
function makeI18n(): I18nSystem {
    const i18n = new I18nSystem();
    (i18n as any).loadJson = async (p: string) => readLocale(p.replace('i18n/', ''));
    (i18n as any).loadFont = async () => { throw new Error('no font'); };
    return i18n;
}

/** 四語都載入後，從每個語系的字串表刪掉指定鍵，模擬「翻譯尚未入庫」 */
async function loadAllWithout(keys: readonly string[]): Promise<I18nSystem> {
    const i18n = makeI18n();
    for (const lang of LANGS) await i18n.setLocale(lang);
    const cache: Map<string, { strings: Record<string, string> }> = (i18n as any).cache;
    for (const assets of cache.values()) for (const k of keys) delete assets.strings[k];
    return i18n;
}

/** 與場景 tOrZh、面板 closedText 同一規則：真服務查不到（回傳 key）就用備用中文 */
const tOrZhWith = (i18n: I18nSystem) => (key: string, zh: string): string => {
    const s = i18n.t(key);
    return s === key ? zh : s;
};

const ok = (gained: number, over: Partial<PracticeOutcomeLike> = {}): PracticeOutcomeLike => ({ ok: true, gained, ...over });

export function createLifeNewKeysFallbackSuite(): TestSuite {
    const suite = new TestSuite('LifeNewKeysFallback（新鍵未翻譯時顯示中文備用字）');

    suite.test('未翻譯：刪掉五個新鍵後，四語 t(key) 都回傳 key（呼叫端必須走備用中文）', async () => {
        const i18n = await loadAllWithout(NEW_KEYS);
        for (const lang of LANGS) {
            await i18n.setLocale(lang);
            for (const key of NEW_KEYS) assert.equals(key, i18n.t(key), `${lang} ${key} 查不到 → 回傳 key`);
        }
    });

    suite.test('未翻譯：四語都顯示中文備用字，不外洩鍵名（打工、次數已滿、沒加到經驗、經驗 +N、聽書、打烊）', async () => {
        const i18n = await loadAllWithout(NEW_KEYS);
        for (const lang of LANGS) {
            await i18n.setLocale(lang);
            const tr = tOrZhWith(i18n);
            assert.equals('打工完成：金 +3・經驗 +4', workshopToast(3, practiceExpHint(ok(4), tr), tr), `${lang} 打工`);
            assert.equals('打工完成：金 +3・本季練習次數已滿', workshopToast(3, practiceExpHint({ ok: false, reason: 'quotaExhausted', gained: 0 }, tr), tr), `${lang} 次數已滿`);
            assert.equals('這次沒有加到經驗', practiceExpHint({ ok: false, reason: 'invalidSkill', gained: 0 }, tr).text, `${lang} 沒加到`);
            const listen = listenToast(2, practiceExpHint(ok(2), tr), tr);
            assert.isTrue(listen.indexOf('2') >= 0 && !/^life\./.test(listen), `${lang} 聽書：${listen}`);
            assert.isTrue(!/life\.(work|workshop|sign)\./.test(workshopToast(3, practiceExpHint(ok(1), tr), tr)), `${lang} 不顯示鍵名`);
            const closed = tr('life.sign.closed_tag', '打烊');
            assert.equals('打烊', closed, `${lang} 打烊小牌用備用字`);
            const r = closedTagRect({ x: 0, y: 0, w: 60, h: 30 }, 390, 844, closed);
            assert.isTrue(r.rect.w > 0 && r.fontPx >= 12, `${lang} 小牌可排版`);
        }
    });

    suite.test('已翻譯：鍵存在時 t 與 tOrZh 用翻譯，不用備用中文', async () => {
        const i18n = makeI18n();
        for (const lang of LANGS) await i18n.setLocale(lang);
        const cache: Map<string, { strings: Record<string, string> }> = (i18n as any).cache;
        for (const assets of cache.values()) for (const k of NEW_KEYS) assets.strings[k] = `譯:${k}`;
        for (const lang of LANGS) {
            await i18n.setLocale(lang);
            for (const k of NEW_KEYS) assert.equals(`譯:${k}`, i18n.t(k), `${lang} ${k} 有翻譯時用翻譯`);
            assert.equals(`譯:life.sign.closed_tag`, tOrZhWith(i18n)('life.sign.closed_tag', '打烊'), `${lang} tOrZh 有翻譯時不用備用字`);
        }
    });

    suite.test('備用中文寫在程式裡（cocos/ 內），且 key 與備用字成對出現', () => {
        const cocos = path.join(ROOT, 'assets/scripts/ui/life/cocos');
        const src = fs.readFileSync(path.join(cocos, 'LifePracticeHint.ts'), 'utf8') + fs.readFileSync(path.join(cocos, 'BuildingSignsPanel.ts'), 'utf8');
        assert.isTrue(src.indexOf("'life.work.exp_gain', '經驗 +{0}'") >= 0);
        assert.isTrue(src.indexOf("'life.work.quota_full', '本季練習次數已滿'") >= 0);
        assert.isTrue(src.indexOf("'life.work.no_exp', '這次沒有加到經驗'") >= 0);
        assert.isTrue(src.indexOf("'life.workshop.done_gold', '打工完成：金 +{0}'") >= 0);
        assert.isTrue(src.indexOf("'life.sign.closed_tag'") >= 0 && src.indexOf("'打烊'") >= 0);
    });

    return suite;
}
