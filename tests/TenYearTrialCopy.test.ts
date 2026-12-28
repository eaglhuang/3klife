/**
 * TenYearTrialCopy.test.ts — 十歲歷練文案守門
 *
 * 涵蓋：TRIAL_COPY_ZH 與 i18n-requests/1228-c-trial.json 的 zhTW 逐鍵一致（不缺、不多）；
 * 畫面與回饋程式用到的 ui.tenYearTrial.* 字面鍵都有後備；畫面與回饋檔的程式碼（去掉註解）不含中文字。
 */
import { TestSuite, assert } from './TestRunner';
import { TRIAL_COPY_ZH } from '../assets/scripts/core/systems/TenYearTrialCopy';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('fs') as typeof import('fs');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const path = require('path') as typeof import('path');

const ROOT = path.resolve(__dirname, '..');
const CJK = /[\u3400-\u9fff\uf900-\ufaff]/;

function stripComments(src: string): string {
    return src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
}

export function createTenYearTrialCopySuite(): TestSuite {
    const suite = new TestSuite('TenYearTrialCopy');

    suite.test('TRIAL_COPY_ZH 與 i18n-requests 的 zhTW 逐鍵一致', () => {
        const req = JSON.parse(fs.readFileSync(path.join(ROOT, 'i18n-requests', '1228-c-trial.json'), 'utf8')) as { requests: { key: string; zhTW: string }[] };
        const fromJson: Record<string, string> = {};
        for (const r of req.requests) fromJson[r.key] = r.zhTW;
        assert.equals(Object.keys(fromJson).length, Object.keys(TRIAL_COPY_ZH).length);
        for (const k of Object.keys(fromJson)) {
            assert.equals(fromJson[k], TRIAL_COPY_ZH[k], k);
        }
    });

    suite.test('畫面與回饋程式的字面鍵都有繁中後備', () => {
        const files = ['assets/scripts/ui/core/TenYearTrialPage.ts', 'assets/scripts/core/systems/TenYearTrialFeedback.ts'];
        for (const f of files) {
            const src = fs.readFileSync(path.join(ROOT, f), 'utf8');
            const keys = src.match(/ui\.tenYearTrial\.[A-Za-z_][A-Za-z_.]*/g) || [];
            for (const k of keys) {
                if (k.endsWith('.')) continue; // 動態鍵前綴（例如 route.${id}），由各自的完整鍵覆蓋
                assert.isTrue(TRIAL_COPY_ZH[k] !== undefined, `${f} 用到的鍵沒有後備：${k}`);
            }
        }
    });

    suite.test('畫面與回饋程式碼（去掉註解後）不含硬寫的中文', () => {
        const files = ['assets/scripts/ui/core/TenYearTrialPage.ts', 'assets/scripts/core/systems/TenYearTrialFeedback.ts'];
        for (const f of files) {
            const code = stripComments(fs.readFileSync(path.join(ROOT, f), 'utf8'));
            const lines = code.split('\n');
            for (let i = 0; i < lines.length; i++) {
                assert.isFalse(CJK.test(lines[i]), `${f}:${i + 1} 含中文字：${lines[i].trim()}`);
            }
        }
    });

    return suite;
}
