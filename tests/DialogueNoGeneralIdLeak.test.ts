/* eslint-disable @typescript-eslint/no-require-imports */
/**
 * DialogueNoGeneralIdLeak.test.ts — 對白／toast 組字時，武將名不露 id。
 *
 * 1. 名冊查不到、主檔有名字 → 顯示主檔名字。
 * 2. 名冊與主檔都沒有 → 顯示 ui.general.ux.id_unknown 的譯文（「未知」），不露 id。
 * 3. 任何情況輸出都不含武將 id。
 * 4. 四語系的「未知」譯文不含「小寫英文-小寫英文」形式（像 id 的字串）。
 */
import { assert, TestSuite } from './TestRunner';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('fs') as typeof import('fs');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const path = require('path') as typeof import('path');

const ROOT = path.resolve(__dirname, '..');
const ID_SHAPE = /\b[a-z]+-[a-z]+\b/;
const UNKNOWN_KEY = 'ui.general.ux.id_unknown';
const LOCALES = ['zh-TW', 'zh-CN', 'en', 'ja'] as const;

function loadLocale(name: string): Record<string, string> {
    return JSON.parse(fs.readFileSync(path.join(ROOT, 'assets', 'resources', 'i18n', `${name}.json`), 'utf8')) as Record<string, string>;
}

const GHOST_ID = 'gen-ghost-hero';
const GHOST_NAME = '幽影將';
const TEXT = '來吧';

/**
 * 透過 ServiceLoader 真正的 dialogue.setup 取出 toast 回呼，再呼叫它。
 * 不自己複製組字邏輯，測的就是 ServiceLoader.ts 裡那段。
 */
function captureToast(templates: Array<{ id: string; name: string }>): (generalId: string, text: string) => string {
    const { ServiceLoader } = require('../assets/scripts/core/managers/ServiceLoader') as typeof import('../assets/scripts/core/managers/ServiceLoader');
    const { DialogueSystem } = require('../assets/scripts/core/dialogue/DialogueSystem') as typeof import('../assets/scripts/core/dialogue/DialogueSystem');
    const loader = ServiceLoader.getInstance();
    const sentinel = new Error('__captured__');
    let captured = null as ((generalId: string, text: string) => void) | null;
    const origSetup = DialogueSystem.prototype.setup;
    loader.session.setGeneralTemplates(templates as never);
    DialogueSystem.prototype.setup = function (...args: unknown[]): void {
        captured = args[4] as (generalId: string, text: string) => void;
        throw sentinel;
    };
    try {
        try { loader.initialize(); } catch (e) { if (e !== sentinel) throw e; }
    } finally {
        DialogueSystem.prototype.setup = origSetup;
    }
    assert.isTrue(captured !== null, '未取得 dialogue toast 回呼');
    const cb = captured as (generalId: string, text: string) => void;
    return (generalId: string, text: string): string => {
        let toast = '';
        const emit = loader.event.emit;
        loader.event.emit = ((name: string, payload?: { message?: string }) => {
            if (name === 'SHOW_TOAST') toast = payload?.message ?? '';
        }) as typeof emit;
        try { cb(generalId, text); } finally { loader.event.emit = emit; }
        return toast;
    };
}

/**
 * 每個測試用獨立的 ServiceLoader 單例：ServiceLoader.initialize() 只會跑一次，
 * 若前面的測試已經初始化過，這裡的 dialogue.setup 就不會再被呼叫。
 * 測完還原原本的單例，不影響後面的測試。
 */
function withIsolatedLoader<T>(body: () => T): T {
    const cls = (require('../assets/scripts/core/managers/ServiceLoader') as typeof import('../assets/scripts/core/managers/ServiceLoader')).ServiceLoader as unknown as { instance: unknown };
    const prev = cls.instance;
    cls.instance = null;
    try { return body(); } finally { cls.instance = prev; }
}

async function withIsolatedLoaderAsync<T>(body: () => Promise<T>): Promise<T> {
    const cls = (require('../assets/scripts/core/managers/ServiceLoader') as typeof import('../assets/scripts/core/managers/ServiceLoader')).ServiceLoader as unknown as { instance: unknown };
    const prev = cls.instance;
    cls.instance = null;
    try { return await body(); } finally { cls.instance = prev; }
}

export function createDialogueNoGeneralIdLeakSuite(): TestSuite {
    const suite = new TestSuite('DialogueNoGeneralIdLeak（對白不露武將 id）');

    suite.test('名冊查不到、主檔有名字 → 用主檔名字，不露 id', () => withIsolatedLoader(() => {
        const toast = captureToast([{ id: GHOST_ID, name: GHOST_NAME }]);
        const msg = toast(GHOST_ID, TEXT);
        assert.equals(`${GHOST_NAME}：${TEXT}`, msg);
    }));

    suite.test('名冊與主檔都沒有 → 顯示 id_unknown 譯文（未知），不露 id', () => withIsolatedLoader(() => {
        const toast = captureToast([]);
        const msg = toast(GHOST_ID, TEXT);
        const unknown = loadLocale('zh-TW')[UNKNOWN_KEY];
        assert.equals(`${unknown}：${TEXT}`, msg);
        assert.equals('未知', unknown);
    }));

    suite.test('任何情況輸出都不含武將 id', () => withIsolatedLoader(() => {
        assert.isFalse(captureToast([{ id: GHOST_ID, name: GHOST_NAME }])(GHOST_ID, TEXT).includes(GHOST_ID));
        assert.isFalse(captureToast([])(GHOST_ID, TEXT).includes(GHOST_ID));
    }));

    suite.test('四語系「未知」譯文不含 小寫英文-小寫英文 形式', () => withIsolatedLoader(() => {
        for (const locale of LOCALES) {
            const value = loadLocale(locale)[UNKNOWN_KEY];
            assert.isTrue(typeof value === 'string' && value.length > 0, `${locale} 缺 ${UNKNOWN_KEY}`);
            assert.isFalse(ID_SHAPE.test(`${value}：${TEXT}`), `${locale} 的「${value}」像 id`);
        }
    }));

    return suite;
}

const CJK = /[\u4e00-\u9fff]/;
const GUAN_ID = 'guanyu';
const GUAN_ZH = '關羽';
const NAME_KEY = 'life.find.name.guanyu';
const EN_TEXT = 'Come on';

/** 切換 ServiceLoader 的 i18n 語系（讀本機檔，不碰 cc resources）。結束後由呼叫端還原 zh-TW。 */
async function useLocale(locale: 'zh-TW' | 'zh-CN' | 'en' | 'ja'): Promise<void> {
    const { ServiceLoader } = require('../assets/scripts/core/managers/ServiceLoader') as typeof import('../assets/scripts/core/managers/ServiceLoader');
    const i18n = ServiceLoader.getInstance().i18n as unknown as { loadJson: unknown; loadFont: unknown; setLocale: (l: string) => Promise<void> };
    i18n.loadJson = async (p: string) => loadLocale(p.replace('i18n/', ''));
    i18n.loadFont = async () => { throw new Error('no font'); };
    await i18n.setLocale(locale);
}

function setRoster(generals: Array<{ id: string; name: string }>): void {
    const { ServiceLoader } = require('../assets/scripts/core/managers/ServiceLoader') as typeof import('../assets/scripts/core/managers/ServiceLoader');
    (ServiceLoader.getInstance().session as unknown as { _roster: { replaceAll: (g: unknown[]) => void } })._roster.replaceAll(generals);
}

export function createDialogueNameLocaleSuite(): TestSuite {
    const suite = new TestSuite('DialogueNameLocale（對白武將名走既有譯名，不印中文）');

    suite.test('名冊路徑：英文語系下對白不含中文，且用英文譯名', async () => withIsolatedLoaderAsync(async () => {
        try {
            await useLocale('en');
            const toast = captureToast([]);
            setRoster([{ id: GUAN_ID, name: GUAN_ZH }]);
            const msg = toast(GUAN_ID, EN_TEXT);
            assert.isFalse(CJK.test(msg), `英文語系對白含中文：${msg}`);
            assert.equals(`${loadLocale('en')[NAME_KEY]}：${EN_TEXT}`, msg);
        } finally {
            setRoster([]);
            await useLocale('zh-TW');
        }
    }));

    suite.test('主檔路徑：英文語系下對白不含中文，且用英文譯名', async () => withIsolatedLoaderAsync(async () => {
        try {
            await useLocale('en');
            const toast = captureToast([{ id: GUAN_ID, name: GUAN_ZH }]);
            setRoster([]);
            const msg = toast(GUAN_ID, EN_TEXT);
            assert.isFalse(CJK.test(msg), `英文語系對白含中文：${msg}`);
            assert.equals(`${loadLocale('en')[NAME_KEY]}：${EN_TEXT}`, msg);
        } finally {
            await useLocale('zh-TW');
        }
    }));

    suite.test('名冊與主檔路徑：日文、簡中語系用各自譯名', async () => withIsolatedLoaderAsync(async () => {
        try {
            for (const locale of ['ja', 'zh-CN'] as const) {
                await useLocale(locale);
                const toast = captureToast([{ id: GUAN_ID, name: GUAN_ZH }]);
                setRoster([{ id: GUAN_ID, name: GUAN_ZH }]);
                assert.equals(`${loadLocale(locale)[NAME_KEY]}：${EN_TEXT}`, toast(GUAN_ID, EN_TEXT), `${locale} 名冊路徑`);
                setRoster([]);
                assert.equals(`${loadLocale(locale)[NAME_KEY]}：${EN_TEXT}`, toast(GUAN_ID, EN_TEXT), `${locale} 主檔路徑`);
            }
        } finally {
            setRoster([]);
            await useLocale('zh-TW');
        }
    }));

    return suite;
}
