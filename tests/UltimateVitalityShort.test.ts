/**
 * UltimateVitalityShort.test.ts — 精力不足時奧義灰態與原因（PROG-2-11191）
 */
import { assert, TestSuite } from './TestRunner';
import { ULTIMATE_REASON_FONT_DESIGN, ultimateVitalityBlockedPct } from '../assets/scripts/ui/core/UltimateUsage';
import { readableScaleFor } from '../assets/scripts/ui/core/BattleReadableScale';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('fs') as typeof import('fs');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const path = require('path') as typeof import('path');

export function createUltimateVitalityShortSuite(): TestSuite {
    const suite = new TestSuite('UltimateVitalityShort (奧義精力不足提示 PROG-2-11191)');

    suite.test('超過一半可發動；剛好一半以下回報目前百分比（與戰場閘門同門檻）', () => {
        assert.equals(null, ultimateVitalityBlockedPct(100, 100));
        assert.equals(null, ultimateVitalityBlockedPct(51, 100));
        assert.equals(50, ultimateVitalityBlockedPct(50, 100));
        assert.equals(0, ultimateVitalityBlockedPct(0, 100));
        assert.equals(0, ultimateVitalityBlockedPct(10, 0));
    });

    suite.test('實跑值 30% 回報 30（列內原因文字用的百分比，小數無條件捨去）', () => {
        assert.equals(30, ultimateVitalityBlockedPct(30, 100));
        assert.equals(30, ultimateVitalityBlockedPct(30.9, 100));
    });

    suite.test('812x375 橫向：原因字級實際像素 ≥ 11（面板倍數 k 由視窗比例推得，不寫死）', () => {
        const s = 375 / 1080;
        const k = readableScaleFor(s, 0.7);
        assert.isTrue(ULTIMATE_REASON_FONT_DESIGN * k * s >= 11, `實際字高 ${ULTIMATE_REASON_FONT_DESIGN * k * s}`);
    });

    suite.test('原因不寫進招式名欄：獨立原因行、換行開啟、點擊只顯示該行並於計時後還原', () => {
        const src = fs.readFileSync(path.join(process.cwd(), 'assets/scripts/ui/components/UltimateSelectPopup.ts'), 'utf8') as string;
        assert.isTrue(src.includes('`RowReason_${skill.skillId}`'), '缺原因行節點');
        assert.isTrue(src.includes('reasonNode.active = true;'), '原因行未顯示');
        assert.isTrue(src.includes('label.enableWrapText = true;'), '原因行未開換行');
        assert.isTrue(!/_flashRowReason\(nameNode/.test(src), '仍把原因寫進招式名欄');
        assert.isTrue(src.includes('this.unschedule(restore);') && src.includes('this.scheduleOnce(restore, ROW_REASON_SHOW_SEC);'), '重按未取消舊計時或未計時還原');
    });

    suite.test('四語系有兩組鍵、保留佔位、不出現 AI／系統字樣', () => {
        for (const locale of ['zh-TW', 'zh-CN', 'en', 'ja']) {
            const table = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'assets/resources/i18n', `${locale}.json`), 'utf8')) as Record<string, string>;
            const short = table['ui.ultimate.vitality_short'];
            const need = table['ui.ultimate.vitality_need'];
            assert.isTrue(!!short && !!need && need.includes('{0}'), locale);
            assert.isTrue(!/AI|系統|系统|システム|system/.test(short + need), locale);
        }
    });

    return suite;
}
