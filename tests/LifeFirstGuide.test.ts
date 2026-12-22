/**
 * LifeFirstGuide.test.ts — 第一次進生活圈三步引導（純邏輯，PROG-2-12640）
 * 鎖住：三步順序、做到動作才前進、錯的動作忽略、略過與完成後不再出現、缺武將／店家自動略過不卡住、
 * 被其他提示擋住時不畫但進度不變、存取經注入的本機偏好（壞值當全新）、直式橫式排版不超出畫面。
 */
import { assert, TestSuite } from './TestRunner';
import {
    FIRST_GUIDE_STEPS, FIRST_GUIDE_STORAGE_KEY, FRESH_FIRST_GUIDE, applyGuideEvent, currentGuideStep, firstGuideRect,
    firstGuideIconRect, firstGuideSkipRect, FIRST_GUIDE_TOP_BAR_REL, guideVisible, loadFirstGuide, normalizeFirstGuide, resolveGuideAvailability, saveFirstGuide, skipFirstGuide, streetFirstVisitBlocksGuide,
} from '../assets/scripts/ui/life/LifeFirstGuide';
import type { FirstGuideState, GuideBlockedContext } from '../assets/scripts/ui/life/LifeFirstGuide';
import type { HintStorage } from '../assets/scripts/ui/life/LifeFirstVisitHint';
import { FIRST_GUIDE_FALLBACK } from '../assets/scripts/ui/life/cocos/LifeFirstGuideView';

function memoryStorage(initial: Record<string, string> = {}): HintStorage & { data: Record<string, string> } {
    const data = { ...initial };
    return { data, getItem: (k) => (k in data ? data[k] : null), setItem: (k, v) => { data[k] = v; } };
}

const FREE: GuideBlockedContext = { streetFirstVisit: false, firstHintVisible: false, overlayOpen: false, dragging: false };
const ALL = { hasActor: true, hasVenue: true };

export function createLifeFirstGuideSuite(): TestSuite {
    const suite = new TestSuite('LifeFirstGuide (第一次三步引導)');

    suite.test('三步順序：抓起 -> 放店家 -> 點武將，文字 key 與後備字齊全', () => {
        assert.equals('grab,drop,tap', FIRST_GUIDE_STEPS.map((s) => s.id).join(','));
        for (const s of FIRST_GUIDE_STEPS) assert.isTrue(!!FIRST_GUIDE_FALLBACK[s.key], `缺後備字 ${s.key}`);
    });

    suite.test('做到對的動作才前進，錯的動作忽略，走完即 done', () => {
        let s: FirstGuideState = { ...FRESH_FIRST_GUIDE };
        s = applyGuideEvent(s, 'actor_opened');
        assert.equals(0, s.step);
        s = applyGuideEvent(s, 'dropped_venue');
        assert.equals(0, s.step);
        s = applyGuideEvent(s, 'grabbed');
        assert.equals('drop', currentGuideStep(s)?.id ?? '');
        s = applyGuideEvent(s, 'grabbed');
        assert.equals(1, s.step);
        s = applyGuideEvent(s, 'dropped_venue');
        assert.equals('tap', currentGuideStep(s)?.id ?? '');
        s = applyGuideEvent(s, 'actor_opened');
        assert.isTrue(s.done);
        assert.isTrue(currentGuideStep(s) === null);
        assert.isTrue(applyGuideEvent(s, 'grabbed').done);
    });

    suite.test('略過：直接 done，之後事件與可見性都不再出現', () => {
        const s = skipFirstGuide(applyGuideEvent({ ...FRESH_FIRST_GUIDE }, 'grabbed'));
        assert.isTrue(s.done);
        assert.isFalse(guideVisible(s, FREE));
        assert.isTrue(applyGuideEvent(s, 'dropped_venue').done);
    });

    suite.test('找不到店家：第 2 步自動略過；找不到武將：全部略過，不卡住', () => {
        const atDrop: FirstGuideState = { done: false, step: 1 };
        const noVenue = resolveGuideAvailability(atDrop, { hasActor: true, hasVenue: false });
        assert.equals('tap', currentGuideStep(noVenue)?.id ?? '');
        const noActor = resolveGuideAvailability({ ...FRESH_FIRST_GUIDE }, { hasActor: false, hasVenue: true });
        assert.isTrue(noActor.done);
        const fine = resolveGuideAvailability({ ...FRESH_FIRST_GUIDE }, ALL);
        assert.equals(0, fine.step);
        assert.isFalse(fine.done);
    });

    suite.test('被首訪、第一次提示、視窗或拖曳擋住時不畫，進度不變', () => {
        const s: FirstGuideState = { done: false, step: 1 };
        assert.isTrue(guideVisible(s, FREE));
        for (const k of Object.keys(FREE) as (keyof GuideBlockedContext)[]) {
            assert.isFalse(guideVisible(s, { ...FREE, [k]: true }), `${k} 應擋住`);
        }
        assert.equals(1, s.step);
    });

    suite.test('存取走注入的偏好；壞值、缺欄位、越界都當合法值或全新', () => {
        assert.equals(0, loadFirstGuide(null).step);
        const st = memoryStorage();
        saveFirstGuide(st, { done: false, step: 2 });
        assert.equals(2, loadFirstGuide(st).step);
        assert.isFalse(loadFirstGuide(st).done);
        saveFirstGuide(st, { done: true, step: 1 });
        assert.isTrue(loadFirstGuide(st).done);
        assert.isFalse(loadFirstGuide(memoryStorage({ [FIRST_GUIDE_STORAGE_KEY]: '{壞' })).done);
        assert.equals(0, normalizeFirstGuide({ step: 'x' }).step);
        assert.isTrue(normalizeFirstGuide({ step: 99 }).done);
        assert.equals(0, normalizeFirstGuide({ step: -4 }).step);
        const throwing: HintStorage = { getItem: () => null, setItem: () => { throw new Error('quota'); } };
        saveFirstGuide(throwing, { done: true, step: 3 });
    });

    suite.test('排版：360x640、1080x1920、1920x1080、812x375 泡泡在畫面內、在頂欄下方，圖示與略過鈕在泡泡內且互不重疊', () => {
        for (const [w, h] of [[360, 640], [1080, 1920], [1920, 1080], [812, 375]]) {
            const r = firstGuideRect(w, h);
            const ic = firstGuideIconRect(r);
            const k = firstGuideSkipRect(r);
            assert.isTrue(r.x >= 0 && r.y >= 0 && r.x + r.w <= w && r.y + r.h <= h, `${w}x${h} 泡泡超出`);
            assert.isTrue(r.y + r.h <= h * (1 - FIRST_GUIDE_TOP_BAR_REL) + 0.001, `${w}x${h} 泡泡壓到頂欄`);
            assert.isTrue(ic.x >= r.x && ic.x + ic.w <= r.x + r.w && ic.y >= r.y && ic.y + ic.h <= r.y + r.h, `${w}x${h} 圖示超出泡泡`);
            assert.isTrue(k.x >= r.x && k.x + k.w <= r.x + r.w && k.y >= r.y && k.y + k.h <= r.y + r.h, `${w}x${h} 略過鈕超出泡泡`);
            assert.isTrue(ic.x + ic.w <= k.x, `${w}x${h} 圖示與略過鈕重疊`);
            assert.isTrue(r.w - ic.w - k.w > 100, `${w}x${h} 文字區太窄`);
            assert.isTrue(r.h >= 44, `${w}x${h} 泡泡高不足 44`);
        }
    });

    suite.test('街景首訪：帶路／尋找中擋住引導，完成後不擋；未開始或無資料不擋；完成後的引導可出現', () => {
        assert.isTrue(streetFirstVisitBlocksGuide('escort'));
        assert.isTrue(streetFirstVisitBlocksGuide('searching'));
        assert.isFalse(streetFirstVisitBlocksGuide('done'));
        assert.isFalse(streetFirstVisitBlocksGuide('locked'));
        assert.isFalse(streetFirstVisitBlocksGuide(null));
        const fresh = { ...FRESH_FIRST_GUIDE };
        assert.isFalse(guideVisible(fresh, { ...FREE, streetFirstVisit: streetFirstVisitBlocksGuide('searching') }));
        assert.isTrue(guideVisible(fresh, { ...FREE, streetFirstVisit: streetFirstVisitBlocksGuide('done') }));
        const seen = skipFirstGuide(fresh);
        assert.isFalse(guideVisible(seen, { ...FREE, streetFirstVisit: streetFirstVisitBlocksGuide('done') }));
    });

    return suite;
}
