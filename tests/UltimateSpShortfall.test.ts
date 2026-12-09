/**
 * UltimateSpShortfall.test.ts — 奧義選單 SP 不足判定（PROG-2-10809）headless 測試
 *
 * 鎖住：
 * - ultimateSpShortfallPct 與 GeneralUnit.canUseSkill（currentSp >= maxSp）同一條件；SP 不足時回報還差幾 %。
 * - 奧義小窗 show() 會收下主將 SP，並在範本未就緒時一併暫存、onReady 後重播。
 * - 四語系有 ui.ultimate.need_sp／need_sp_short，且佔位一致。
 */
import { assert, TestSuite } from './TestRunner';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('fs') as typeof import('fs');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const path = require('path') as typeof import('path');

import { ultimateSpShortfallPct } from '../assets/scripts/ui/core/UltimateUsage';

const Module = require('module');
const _origLoad = Module._load;
Module._load = function (request: string, parent: unknown, isMain: boolean) {
    if (request === 'cc/env') return { EDITOR: false, PREVIEW: false };
    return _origLoad.call(this, request, parent, isMain);
};
const { UltimateSelectPopup } = require('../assets/scripts/ui/components/UltimateSelectPopup');

function localeTable(locale: string): Record<string, string> {
    const file = path.join(process.cwd(), 'assets/resources/i18n', `${locale}.json`);
    return JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, string>;
}

export function createUltimateSpShortfallSuite(): TestSuite {
    const suite = new TestSuite('UltimateSpShortfall (奧義 SP 不足灰化與提示 PROG-2-10809)');

    suite.test('SP 滿（含超過）時還差 0%，可發動', () => {
        assert.equals(0, ultimateSpShortfallPct(100, 100));
        assert.equals(0, ultimateSpShortfallPct(120, 100));
    });

    suite.test('SP 0% 時還差 100%；未滿時向上取整', () => {
        assert.equals(100, ultimateSpShortfallPct(0, 100));
        assert.equals(100, ultimateSpShortfallPct(NaN, 100));
        assert.equals(40, ultimateSpShortfallPct(60, 100));
        assert.equals(1, ultimateSpShortfallPct(99.5, 100));
    });

    suite.test('上限無效時以 100 計，與 ultimateRingState 一致', () => {
        assert.equals(50, ultimateSpShortfallPct(50, 0));
        assert.equals(50, ultimateSpShortfallPct(50, NaN));
    });

    suite.test('show() 帶入 SP：建置前先暫存 SP，建置完成前不顯示', () => {
        let built = 0;
        const node = { active: false };
        const fake = { _binder: null, _isBuilt: false, _pendingSkills: null as unknown, _pendingSp: null as unknown,
            _sp: null as unknown, node, _build: () => { built += 1; } };
        const skills = [{ skillId: 'zhang-fei-roar', label: '虎嘯', costSp: 100 }];
        const sp = { current: 0, max: 100 };
        UltimateSelectPopup.prototype.show.call(fake, skills, sp);
        assert.equals(false, node.active);
        assert.equals(sp, fake._pendingSp);
        assert.equals(1, built);
    });

    suite.test('四語系有 need_sp／need_sp_short，且具名佔位與 zh-TW 相同', () => {
        const keys = ['ui.ultimate.need_sp', 'ui.ultimate.need_sp_short'];
        const base = localeTable('zh-TW');
        const placeholders = (t: string) => (t.match(/\{\w+\}|\{\d+\}/g) ?? []).sort().join(',');
        for (const locale of ['zh-TW', 'zh-CN', 'en', 'ja']) {
            const table = localeTable(locale);
            for (const key of keys) {
                assert.isTrue(typeof table[key] === 'string' && table[key].length > 0, `${locale} 缺 ${key}`);
                assert.equals(placeholders(base[key]), placeholders(table[key]), `${locale} ${key} 佔位不一致`);
            }
        }
    });

    return suite;
}
