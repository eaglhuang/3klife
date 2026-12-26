/**
 * DeferredRebuild.test.ts — 年報整頁轉向：下一幀只重建一次、按鈕不會執行兩次
 */
import * as fs from 'fs';
import { TestSuite, assert } from './TestRunner';
import { DeferredRebuild } from '../assets/scripts/ui/core/DeferredRebuild';

function rig() {
    const frames: Array<() => void> = [];
    const count = { builds: 0, confirms: 0 };
    const rebuild = new DeferredRebuild((run) => { frames.push(run); }, () => { count.builds++; });
    return { rebuild, count, frame: () => { frames.splice(0).forEach((run) => run()); }, tap: () => rebuild.confirm(() => { count.confirms++; }) };
}

export function createDeferredRebuildSuite(): TestSuite {
    const suite = new TestSuite('DeferredRebuild (年報重建)');

    suite.test('同一幀兩次尺寸改變：當幀不建，下一幀只建一次', () => {
        const r = rig();
        r.rebuild.request();
        r.rebuild.request();
        assert.equals(0, r.count.builds);
        r.frame();
        assert.equals(1, r.count.builds);
    });

    suite.test('重建排隊中按不動；連按兩下只執行一次；按完不再重建', () => {
        const r = rig();
        r.rebuild.request();
        r.tap();
        assert.equals(0, r.count.confirms);
        r.frame();
        r.tap();
        r.tap();
        r.rebuild.request();
        r.frame();
        assert.equals(1, r.count.confirms);
        assert.equals(1, r.count.builds);
    });

    suite.test('被新畫面取代後，舊的排隊不再重建；年報頁有接上', () => {
        const r = rig();
        r.rebuild.request();
        r.rebuild.cancel();
        r.frame();
        assert.equals(0, r.count.builds);
        const page = fs.readFileSync('assets/scripts/ui/components/YearReportPage.ts', 'utf8');
        assert.isTrue(page.includes('rebuild.confirm(onConfirm)') && page.includes('rebuild.request()'));
    });

    return suite;
}
