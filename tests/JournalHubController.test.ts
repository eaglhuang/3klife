import { assert, TestSuite } from './TestRunner';
import { DISPATCH_JOB_CATALOG, dispatchBoardRows } from '../assets/scripts/core/systems/DispatchCatalog';
import {
    DISPATCH_AUTO_PICK_LABEL,
    DISPATCH_MAX_ROWS,
    JournalHubController,
    JournalHubDeps,
    MORNING_MAX_LINES,
} from '../assets/scripts/ui/core/JournalHubController';

function makeDeps(overrides: Partial<JournalHubDeps> = {}): JournalHubDeps {
    return {
        morningLines: () => ['昨夜軍營操練', '糧草入庫 120'],
        dispatchRows: () => [{ id: 'd1', title: '護送糧草', scoreText: '品質 B' }],
        ...overrides,
    };
}

export function createJournalHubControllerSuite(): TestSuite {
    const suite = new TestSuite('JournalHubController (JRN-06 大廳晨報與派遣板)');

    suite.test('有晨報與派遣資料時顯示內容，空狀態隱藏', () => {
        const view = new JournalHubController(makeDeps()).getFlowView();
        assert.equals('昨夜軍營操練', view.texts.morningLine0);
        assert.isTrue(view.actives.morningLine1);
        assert.isFalse(view.actives.morningLine2);
        assert.isFalse(view.actives.morningEmptyLabel);
        assert.equals('護送糧草', view.texts.dispatchRow0Name);
        assert.equals('品質 B', view.texts.dispatchRow0Score);
        assert.isFalse(view.actives.dispatchEmptyLabel);
    });

    suite.test('晨報與派遣資料都為空時顯示空狀態字串', () => {
        const view = new JournalHubController(makeDeps({ morningLines: () => [], dispatchRows: () => [] })).getFlowView();
        assert.equals('昨夜風平浪靜，暫無要事。', view.texts.morningEmptyLabel);
        assert.equals('目前沒有可派遣的任務', view.texts.dispatchEmptyLabel);
        assert.isTrue(view.actives.morningEmptyLabel);
        assert.isTrue(view.actives.dispatchEmptyLabel);
        assert.isFalse(view.actives.morningLine0);
        assert.isFalse(view.actives.dispatchRow0);
    });

    suite.test('晨報超過 3 則時只取前 3 則（規格 2~3 則）', () => {
        const controller = new JournalHubController(makeDeps({
            morningLines: () => ['a', 'b', 'c', 'd', 'e'],
        }));
        assert.equals(MORNING_MAX_LINES, controller.morningLines().length);
        assert.equals('c', controller.getFlowView().texts.morningLine2);
    });

    suite.test('派遣板超過上限時只顯示前 5 列', () => {
        const rows = Array.from({ length: 7 }, (_, i) => ({ id: `d${i}`, title: `任務${i}`, scoreText: 'C' }));
        const controller = new JournalHubController(makeDeps({ dispatchRows: () => rows }));
        assert.equals(DISPATCH_MAX_ROWS, controller.dispatchRows().length);
        assert.isFalse(controller.getFlowView().actives[`dispatchRow${DISPATCH_MAX_ROWS}`] ?? false);
    });

    suite.test('派遣任務清單每一件都放得下，最後一件「夜探敵營」看得到（PROG-2-12399）', () => {
        assert.isTrue(DISPATCH_JOB_CATALOG.length <= DISPATCH_MAX_ROWS, '任務比列數多，後面的會看不到');
        const rows = dispatchBoardRows({ active: [], completed: [], cooldowns: {} }, DISPATCH_JOB_CATALOG, (id) => id, 0);
        const view = new JournalHubController(makeDeps({ dispatchRows: () => rows })).getFlowView();
        assert.equals('夜探敵營', view.texts.dispatchRow4Name);
        assert.isTrue(view.actives.dispatchRow4);
    });

    suite.test('關閉鈕永遠可按', () => {
        assert.isTrue(new JournalHubController(makeDeps()).getFlowView().enabled.btnClose);
    });

    suite.test('PROG-2-1186：選將列在自動挑選與可派武將間循環；人選不可派時回到自動', () => {
        let generals = [{ id: 'zhao', name: '趙雲' }, { id: 'ma', name: '馬超' }];
        const controller = new JournalHubController(makeDeps({ dispatchGenerals: () => generals }));
        assert.equals('派遣武將：' + DISPATCH_AUTO_PICK_LABEL, controller.getFlowView().texts.dispatchPickerLabel);
        assert.isTrue(controller.pickedGeneralId() === undefined);
        controller.cyclePick(1);
        assert.equals('zhao', controller.pickedGeneralId() ?? '');
        assert.equals('派遣武將：趙雲', controller.getFlowView().texts.dispatchPickerLabel);
        controller.cyclePick(-1);
        controller.cyclePick(-1);
        assert.equals('ma', controller.pickedGeneralId() ?? '');
        generals = [{ id: 'zhao', name: '趙雲' }];
        assert.isTrue(controller.pickedGeneralId() === undefined);
        assert.equals('派遣武將：' + DISPATCH_AUTO_PICK_LABEL, controller.getFlowView().texts.dispatchPickerLabel);
        assert.isFalse(new JournalHubController(makeDeps()).getFlowView().enabled.btnNextDispatchGeneral);
    });

    return suite;
}
