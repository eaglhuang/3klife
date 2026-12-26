/**
 * YearReportController.test.ts — 年報整頁：大事清單、0 項不列、全 0 文案、排隊、版位
 */
import { TestSuite, assert } from './TestRunner';
import { buildYearReport } from '../assets/scripts/core/systems/YearReport';
import { YearReportController, type YearReportPageModel } from '../assets/scripts/ui/core/YearReportController';
import { yearReportLayout } from '../assets/scripts/ui/core/YearReportLayout';

async function setup(isBlocked: () => boolean = () => false) {
    const host = { node: { active: false } };
    const seen: { model?: YearReportPageModel; confirm?: () => void; renders: number } = { renders: 0 };
    const ctrl = new YearReportController({
        mountHost: async () => host,
        translate: (_key, zhTW, ...args) => zhTW.replace(/\{(\d)\}/g, (_m, i: string) => args[Number(i)]),
        nameOf: (id) => `名${id}`,
        render: (_h, model, onConfirm) => { seen.model = model; seen.confirm = onConfirm; seen.renders++; },
        bringToFront: () => undefined,
        isBlocked,
    });
    await ctrl.mount();
    return { host, seen, ctrl };
}

export function createYearReportControllerSuite(): TestSuite {
    const suite = new TestSuite('YearReportController (年報整頁)');

    suite.test('逐人列出；值為 0 的守城項目不列；確認鈕收起', async () => {
        const { host, seen, ctrl } = await setup();
        ctrl.open(undefined);
        assert.isFalse(host.node.active);
        ctrl.open(buildYearReport(3, [{ type: 'died', generalId: 'a', age: 70 }], ['乙'], { year: 3, outcome: 'victory', moraleDelta: 0, populationLost: 0 }, ['b']));
        assert.isTrue(host.node.active);
        assert.equals('第 3 年總結', seen.model!.title);
        assert.equals(2, seen.model!.rows.length);
        assert.equals('a', seen.model!.rows[0].personId);
        assert.equals(-1, seen.model!.rows[0].value);
        assert.equals('名b 尚未結緣，媒人快登門啦', seen.model!.rows[1].text);
        seen.confirm!();
        assert.isFalse(host.node.active);
    });

    suite.test('全部 0：沒有任何列，只留風平浪靜文案', async () => {
        const { seen, ctrl } = await setup();
        ctrl.open(buildYearReport(1, []));
        assert.equals(0, seen.model!.rows.length);
        assert.equals('這一年風平浪靜', seen.model!.calmText);
    });

    suite.test('季事件窗開著時不蓋上去，關掉後才出，且只出一次', async () => {
        let blocked = true;
        const { host, seen, ctrl } = await setup(() => blocked);
        ctrl.open(buildYearReport(1, []));
        ctrl.flush();
        assert.isFalse(host.node.active);
        assert.isTrue(ctrl.isPending);
        blocked = false;
        ctrl.flush();
        ctrl.flush();
        assert.isTrue(host.node.active);
        assert.equals(1, seen.renders);
    });

    suite.test('版位：直版單欄、橫版兩欄右下鈕；超過一屏露半列；按鈕避開安全區', () => {
        const insets = { top: 100, bottom: 80 };
        const portrait = yearReportLayout(1080, 2340, insets, 2.88, 30);
        assert.equals(1, portrait.columns);
        assert.equals(0.5, (portrait.list.h / portrait.rowHeight) % 1);
        assert.isTrue(portrait.button.h >= 44 * 2.88);
        assert.isTrue(portrait.button.y - portrait.button.h / 2 >= -1170 + 80);
        assert.isTrue(portrait.list.y - portrait.list.h / 2 >= portrait.button.y + portrait.button.h / 2);
        const landscape = yearReportLayout(2340, 1080, insets, 2.88, 3);
        assert.equals(2, landscape.columns);
        assert.isTrue(landscape.button.x > 0);
    });

    return suite;
}
