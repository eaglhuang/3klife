// PROG-2-12495：全螢幕彈窗共用逃生閘門的純函式測試
import { assert, TestSuite } from './TestRunner';
import { makePopupDismiss } from '../assets/scripts/ui/core/PopupDismiss';

export function createPopupDismissSuite(): TestSuite {
    const suite = new TestSuite('PopupDismiss');

    suite.test('開啟中觸發會關閉一次並回傳 true', () => {
        let open = true;
        let calls = 0;
        const dismiss = makePopupDismiss(() => open, () => { calls += 1; open = false; });
        assert.isTrue(dismiss(), '開啟中應回傳 true');
        assert.equals<number>(1, calls, 'close 只呼叫一次');
    });

    suite.test('未開啟時觸發不呼叫 close 並回傳 false', () => {
        let calls = 0;
        const dismiss = makePopupDismiss(() => false, () => { calls += 1; });
        assert.isFalse(dismiss(), '未開啟應回傳 false');
        assert.equals<number>(0, calls, 'close 不被呼叫');
    });

    suite.test('已關閉後重複觸發不重複關閉', () => {
        let open = true;
        let calls = 0;
        const dismiss = makePopupDismiss(() => open, () => { calls += 1; open = false; });
        dismiss();
        assert.isFalse(dismiss(), '第二次不應再關');
        assert.equals<number>(1, calls, 'close 總共只呼叫一次');
    });
    return suite;
}

if (require.main === module) {
    void createPopupDismissSuite().run().then((results) => {
        for (const r of results) console.log(`${r.passed ? 'PASS' : 'FAIL'} ${r.caseName}`);
        const failed = results.filter((r) => !r.passed).length;
        console.log(`${results.length - failed}/${results.length} passed`);
        if (failed > 0) process.exitCode = 1;
    });
}
