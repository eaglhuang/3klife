/**
 * AcademyGradResultRotate1225.test.ts — 結業結算手機頁開著時轉向：換成該方向的版面重畫，來回不重建、不丟狀態。
 */
import { view } from 'cc';
import { assert, TestSuite } from './TestRunner';
import { AcademyGradResultPage } from '../assets/scripts/ui/coreux/AcademyGradResultPage';
import type { AcademyGradView } from '../assets/scripts/ui/coreux/AcademyGradLayout';

const PHONE = { width: 1080, height: 1920 };
const LANDSCAPE = { width: 1920, height: 1080 };

function withSize<T>(size: { width: number; height: number }, fn: () => T): T {
    const original = view.getVisibleSize;
    (view as { getVisibleSize: unknown }).getVisibleSize = () => size;
    try { return fn(); } finally { (view as { getVisibleSize: unknown }).getVisibleSize = original; }
}

export function createAcademyGradResultRotate1225Suite(): TestSuite {
    const suite = new TestSuite('AcademyGradResultRotate1225 (結業結算手機頁轉向)');

    suite.test('直橫都顯示：轉向只重畫，不收起、頁面不重建', () => {
        const parent = { children: [] as unknown[], getChildByName: () => null };
        const state = { made: 0, shows: 0, hides: 0, renders: 0, resize: (() => undefined) as () => void };
        const page = new AcademyGradResultPage(true, () => {
            state.made++;
            return {
                node: { isValid: true, parent, setSiblingIndex: () => undefined, on: (_e: string, fn: () => void) => { state.resize = fn; } } as never,
                show: () => { state.shows++; },
                hide: () => { state.hides++; },
                render: () => { state.renders++; },
            };
        });
        const data = {} as AcademyGradView;
        assert.isTrue(withSize(PHONE, () => page.sync(parent as never, data, () => undefined)));
        const rendersBefore = state.renders;
        withSize(LANDSCAPE, () => state.resize());
        withSize(PHONE, () => state.resize());
        assert.equals(rendersBefore + 2, state.renders);
        assert.equals(0, state.hides);
        assert.equals(1, state.made);
        assert.isTrue(withSize(LANDSCAPE, () => page.sync(parent as never, data, () => undefined)));
    });

    suite.test('資料清掉後收起：之後的轉向事件不重畫', () => {
        const parent = { children: [] as unknown[], getChildByName: () => null };
        const state = { hides: 0, renders: 0, resize: (() => undefined) as () => void };
        const page = new AcademyGradResultPage(true, () => ({
            node: { isValid: true, parent, setSiblingIndex: () => undefined, on: (_e: string, fn: () => void) => { state.resize = fn; } } as never,
            show: () => undefined,
            hide: () => { state.hides++; },
            render: () => { state.renders++; },
        }));
        withSize(LANDSCAPE, () => page.sync(parent as never, {} as AcademyGradView, () => undefined));
        assert.isFalse(withSize(LANDSCAPE, () => page.sync(parent as never, null, () => undefined)));
        assert.equals(1, state.hides);
        const renders = state.renders;
        withSize(PHONE, () => state.resize());
        assert.equals(renders, state.renders);
    });

    return suite;
}
