// @spec-source → 載入畫面先載完語系再切場景；PROG-2-12337
/**
 * I18nPreload.test.ts
 * 鎖住：切大廳／戰場前語系已載完（t 不回鍵名）；失敗或逾時照常進場景，載完後仍能取得譯文；載入畫面與戰場入口真的有接。
 */
import { TestSuite, assert } from './TestRunner';
import { I18nSystem } from '../assets/scripts/core/systems/I18nSystem';
import { preloadLocaleBeforeScene } from '../assets/scripts/core/systems/I18nPreload';

const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const KEY = 'year1.panel.go';
const readSrc = (rel: string): string => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function makeI18n(delayMs = 0, fail = false, state: { fail: boolean } = { fail }): I18nSystem {
    const i18n = new I18nSystem();
    (i18n as any).loadJson = async (p: string) => {
        if (delayMs > 0) await new Promise((r) => setTimeout(r, delayMs));
        if (state.fail) throw new Error('load failed');
        return JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/resources/i18n', `${p.replace('i18n/', '')}.json`), 'utf8'));
    };
    (i18n as any).loadFont = async () => { throw new Error('no font'); };
    return i18n;
}

export function createI18nPreloadSuite(): TestSuite {
    const suite = new TestSuite('I18nPreload (切場景前先載完語系 PROG-2-12337)');

    suite.test('切場景前預載完成：t(key) 回傳譯文，不是鍵名', async () => {
        const i18n = makeI18n();
        assert.equals(KEY, i18n.t(KEY), '未載入時只會是鍵名（修前現象）');
        assert.equals('loaded', await preloadLocaleBeforeScene(i18n, 1000));
        assert.isTrue(i18n.t(KEY) !== KEY, '預載後不可回鍵名');
        assert.equals('already', await preloadLocaleBeforeScene(i18n, 1000), '已載入直接放行');
    });

    suite.test('載入失敗：不擋進場景，回報 failed 並警告一次', async () => {
        const warns: string[] = [];
        const result = await preloadLocaleBeforeScene(makeI18n(0, true), 1000, (m) => warns.push(m));
        assert.equals('failed', result);
        assert.isTrue(warns.length >= 1);
    });

    suite.test('載入失敗不快取空字典：之後可重試，重試成功後 t 回譯文', async () => {
        const state = { fail: true };
        const i18n = makeI18n(0, true, state);
        assert.equals('failed', await preloadLocaleBeforeScene(i18n, 1000));
        assert.isFalse(i18n.isLoaded, '失敗不可被當成已載入');
        state.fail = false;
        assert.equals('loaded', await preloadLocaleBeforeScene(i18n, 1000));
        assert.isTrue(i18n.t(KEY) !== KEY);
    });

    suite.test('逾時：不擋進場景，載完後訂閱者收到通知且 t 回譯文', async () => {
        const i18n = makeI18n(120);
        let notified = 0;
        i18n.onLocaleChanged(() => { notified++; });
        const result = await preloadLocaleBeforeScene(i18n, 20);
        assert.equals('timeout', result);
        assert.equals(0, notified, '逾時當下還沒載完');
        await i18n.ensureLoaded();
        assert.isTrue(notified >= 1, '載完要通知面板重畫');
        assert.isTrue(i18n.t(KEY) !== KEY, '載完後不可回鍵名');
    });

    suite.test('入口真的有接：載入畫面切場景前等語系；戰場入口 ensureLoaded', () => {
        const loading = readSrc('assets/scripts/ui/scenes/LoadingScene.ts');
        const pre = loading.indexOf('preloadLocaleBeforeScene(services().i18n');
        const wait = loading.indexOf('await localeReady');
        const load = loading.indexOf('director.loadScene(target.name');
        assert.isTrue(pre > 0 && wait > pre && load > wait, 'LoadingScene 必須在 loadScene 前 await 語系預載');
        assert.isTrue(readSrc('assets/scripts/battle/views/BattleScene.ts').includes('i18n.ensureLoaded()'), '戰場直入路徑要 ensureLoaded');
    });

    return suite;
}
