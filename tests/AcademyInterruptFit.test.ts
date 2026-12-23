/** 直式打斷彈窗卡片高度貼內容（interruptCardFit） */
import { assert, TestSuite } from './TestRunner';
import { interruptCardFit } from '../assets/scripts/ui/core/AcademyInterruptFit';

export function createAcademyInterruptFitSuite(): TestSuite {
    const suite = new TestSuite('AcademyInterruptFit');
    const view = (body: string, options: number): Parameters<typeof interruptCardFit>[0] => ({
        texts: { interruptBody: body }, enabled: {},
        actives: Object.fromEntries([0, 1, 2].map((i) => [`interruptOption${i}`, i < options])),
    });

    suite.test('單鍵型短內文：卡片遠小於滿版，確定鈕接在提示下', () => {
        const fit = interruptCardFit(view('重大共鳴', 0));
        assert.isTrue(fit.strokeHeight < 1000, String(fit.strokeHeight));
        const { AcademyInterruptHintLabel: hint, AcademyInterruptConfirm: confirm } = fit.rows;
        assert.equals(hint.top + hint.height + 39, confirm.top);
    });

    suite.test('三選項長內文：不超過原版高度，列不重疊', () => {
        const fit = interruptCardFit(view('長'.repeat(300), 3));
        assert.isTrue(fit.strokeHeight <= 1911, String(fit.strokeHeight));
        const rows = Object.values(fit.rows).sort((a, b) => a.top - b.top);
        for (let i = 1; i < rows.length; i++) assert.isTrue(rows[i].top >= rows[i - 1].top + rows[i - 1].height, `重疊 ${i}`);
    });

    return suite;
}
