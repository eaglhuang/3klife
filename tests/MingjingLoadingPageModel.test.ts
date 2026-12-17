/**
 * MingjingLoadingPageModel.test.ts — 命鏡載入畫面：進度限制、百分比、提示句譯文與備援。
 */
import { assert, TestSuite } from './TestRunner';
import { clampProgress, mingjingLoadingView, type MingjingLoadingInput } from '../assets/scripts/ui/coreux/MingjingLoadingPageModel';

const NO_I18N = () => undefined;
const BASE: MingjingLoadingInput = { progress: 0.5, tipKey: null, tipFallback: null };

export function createMingjingLoadingPageModelSuite(): TestSuite {
    const suite = new TestSuite('MingjingLoadingPageModel (命鏡載入畫面)');

    suite.test('進度限制在 0～1，非有限值當 0', () => {
        assert.equals(clampProgress(-0.2), 0);
        assert.equals(clampProgress(1.7), 1);
        assert.equals(clampProgress(Number.NaN), 0);
        assert.equals(clampProgress(0.25), 0.25);
    });

    suite.test('百分比取整數，進度條比例同步', () => {
        const view = mingjingLoadingView({ ...BASE, progress: 0.666 }, NO_I18N);
        assert.equals(view.percent, 67);
        assert.equals(view.progressRatio, 0.666);
        assert.equals(view.progressLabel, '載入中 67%');
    });

    suite.test('沒有提示 ID 時用資料檔的中文提示', () => {
        const view = mingjingLoadingView({ ...BASE, tipKey: null, tipFallback: '去學府看看有沒有新課。' }, NO_I18N);
        assert.equals(view.tipText, '去學府看看有沒有新課。');
    });

    suite.test('沒有提示也沒有備援時用預設白話提示', () => {
        const view = mingjingLoadingView(BASE, NO_I18N);
        assert.equals(view.tipText, '先到大廳看看今天有什麼事。');
    });

    suite.test('提示 ID 有譯文時用譯文，忽略備援', () => {
        const lookup = (key: string) => (key === 'ui.mingjing.loading.tip_x' ? '多看看城裡的人。' : undefined);
        const view = mingjingLoadingView({ progress: 0, tipKey: 'ui.mingjing.loading.tip_x', tipFallback: '舊文字' }, lookup);
        assert.equals(view.tipText, '多看看城裡的人。');
    });

    suite.test('標題與小提示標籤有譯文時替換', () => {
        const lookup = (key: string) => (key === 'ui.mingjing.loading.title' ? 'Mingjing' : undefined);
        const view = mingjingLoadingView(BASE, lookup);
        assert.equals(view.title, 'Mingjing');
        assert.equals(view.tipLabel, '小提示');
    });

    return suite;
}
