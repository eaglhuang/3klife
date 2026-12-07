/**
 * LifeFirstVisitHint.test.ts — 生活圈首次進入 4 步提示（純邏輯）
 * 鎖住：4 步順序、按下一步逐步前進、走完或略過即標記已看過且不再出現、中途離開從未看完的那步接續、
 * 壞存檔當全新、存取經注入的本機偏好、排版在 812x375 不溢出、四語系都有字且不含「AI」「系統」。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import {
    DEFAULT_FIRST_VISIT_HINT_CONFIG, FRESH_FIRST_VISIT_HINT, advanceFirstVisitHint, currentFirstVisitHintStep,
    firstVisitHintRect, firstVisitSkipRect, loadFirstVisitHint, normalizeFirstVisitHintState, saveFirstVisitHint, skipFirstVisitHint,
} from '../assets/scripts/ui/life/LifeFirstVisitHint';
import type { HintStorage } from '../assets/scripts/ui/life/LifeFirstVisitHint';

const DATA = path.resolve(__dirname, '../assets/resources/data/life-first-visit-hint.json');
const cfg = DEFAULT_FIRST_VISIT_HINT_CONFIG;

function memoryStorage(initial: Record<string, string> = {}): HintStorage & { data: Record<string, string> } {
    const data = { ...initial };
    return {
        data,
        getItem: (k: string) => (k in data ? data[k] : null),
        setItem: (k: string, v: string) => { data[k] = v; },
    };
}

export function createLifeFirstVisitHintSuite(): TestSuite {
    const suite = new TestSuite('LifeFirstVisitHint (生活圈首次提示)');

    suite.test('資料：四步、順序固定、每步 key 在四語系都有字', () => {
        assert.lengthEquals(4, cfg.steps);
        assert.equals('look_street', cfg.steps[0].id);
        assert.equals('buy_material', cfg.steps[1].id);
        assert.equals('practice_make', cfg.steps[2].id);
        assert.equals('sell_market', cfg.steps[3].id);
        const raw = JSON.parse(fs.readFileSync(DATA, 'utf8'));
        for (const lang of ['zh-TW', 'zh-CN', 'en', 'ja']) {
            for (const step of cfg.steps) {
                assert.isTrue(typeof raw.i18n[lang][step.key] === 'string' && raw.i18n[lang][step.key].length > 0, `${lang} 缺 ${step.key}`);
            }
            assert.isTrue(typeof raw.i18n[lang][cfg.skipKey] === 'string', `${lang} 缺略過字`);
        }
    });

    suite.test('玩家可見文字：zh-TW 不出現「AI」「系統」', () => {
        const raw = JSON.parse(fs.readFileSync(DATA, 'utf8'));
        for (const v of Object.values(raw.i18n['zh-TW']) as string[]) {
            assert.notContains(v, 'AI');
            assert.notContains(v, '系統');
        }
    });

    suite.test('全新狀態從第 1 步開始，未標記已看過', () => {
        const s = loadFirstVisitHint(null, cfg);
        assert.isFalse(s.seen);
        assert.equals(0, s.step);
        assert.equals('life.first_hint.step_1', currentFirstVisitHintStep(s, cfg)?.key ?? '');
    });

    suite.test('按下一步逐步前進，第 4 步後走完即已看過、之後沒有當前步', () => {
        let s = { ...FRESH_FIRST_VISIT_HINT };
        const keys: string[] = [];
        for (let i = 0; i < 4; i++) {
            const step = currentFirstVisitHintStep(s, cfg);
            assert.isTrue(step !== null, `第 ${i + 1} 步應存在`);
            keys.push(step!.key);
            s = advanceFirstVisitHint(s, cfg);
        }
        assert.equals('life.first_hint.step_4', keys[3]);
        assert.isTrue(s.seen);
        assert.isTrue(null === currentFirstVisitHintStep(s, cfg));
    });

    suite.test('略過：立刻標記已看過', () => {
        const s = skipFirstVisitHint({ seen: false, step: 1 });
        assert.isTrue(s.seen);
        assert.isTrue(null === currentFirstVisitHintStep(s, cfg));
    });

    suite.test('中途離開：存檔後再讀回，從未看完的那步接續', () => {
        const storage = memoryStorage();
        saveFirstVisitHint(storage, advanceFirstVisitHint({ ...FRESH_FIRST_VISIT_HINT }, cfg), cfg);
        const back = loadFirstVisitHint(storage, cfg);
        assert.isFalse(back.seen);
        assert.equals(1, back.step);
        assert.equals('life.first_hint.step_2', currentFirstVisitHintStep(back, cfg)?.key ?? '');
    });

    suite.test('存檔標記已看過後，再進來不再出現', () => {
        const storage = memoryStorage();
        saveFirstVisitHint(storage, skipFirstVisitHint({ ...FRESH_FIRST_VISIT_HINT }), cfg);
        const back = loadFirstVisitHint(storage, cfg);
        assert.isTrue(back.seen);
        assert.isTrue(null === currentFirstVisitHintStep(back, cfg));
    });

    suite.test('壞存檔當全新：非 JSON、缺欄位、型別錯、step 超界都安全處理', () => {
        assert.equals(false, loadFirstVisitHint(memoryStorage({ [cfg.storageKey]: '{壞掉' }), cfg).seen);
        assert.equals(0, loadFirstVisitHint(memoryStorage({ [cfg.storageKey]: '"str"' }), cfg).step);
        assert.equals(0, normalizeFirstVisitHintState({ step: 'x' }, cfg).step);
        assert.equals(0, normalizeFirstVisitHintState({ step: -3 }, cfg).step);
        assert.equals(0, normalizeFirstVisitHintState({ step: 1.5 }, cfg).step);
        const over = normalizeFirstVisitHintState({ step: 99 }, cfg);
        assert.equals(4, over.step);
        assert.isTrue(over.seen);
        assert.isTrue(normalizeFirstVisitHintState({ seen: true }, cfg).seen);
    });

    suite.test('無儲存空間（null）時仍可用，只是不記住', () => {
        const s = loadFirstVisitHint(null, cfg);
        saveFirstVisitHint(null, advanceFirstVisitHint(s, cfg), cfg);
        assert.equals(0, loadFirstVisitHint(null, cfg).step);
    });

    suite.test('排版：812x375 與 1920x1080 內，氣泡都在父節點範圍內且不溢出', () => {
        for (const [w, h] of [[812, 375], [1920, 1080]]) {
            const r = firstVisitHintRect(w, h, cfg);
            assert.isTrue(r.x >= 0 && r.y >= 0, `左下角溢出 ${w}x${h}`);
            assert.isTrue(r.x + r.w <= w, `右邊溢出 ${w}x${h}`);
            assert.isTrue(r.y + r.h <= h, `上邊溢出 ${w}x${h}`);
            assert.isTrue(r.h > 0 && r.w > 0);
        }
    });

    suite.test('略過鈕點擊區：812x375 高度至少 44px，且落在氣泡內、不超出右邊', () => {
        for (const [w, h] of [[812, 375], [1920, 1080]]) {
            const bubble = firstVisitHintRect(w, h, cfg);
            const skip = firstVisitSkipRect(bubble);
            assert.isTrue(skip.x >= bubble.x && skip.y >= bubble.y, `略過鈕溢出氣泡左下 ${w}x${h}`);
            assert.isTrue(skip.x + skip.w <= bubble.x + bubble.w, `略過鈕溢出氣泡右邊 ${w}x${h}`);
            assert.isTrue(skip.y + skip.h <= bubble.y + bubble.h, `略過鈕溢出氣泡上緣 ${w}x${h}`);
        }
        const small = firstVisitSkipRect(firstVisitHintRect(812, 375, cfg));
        assert.isTrue(small.h >= 44, `812x375 略過鈕高度 ${small.h} 不足 44px`);
    });

    return suite;
}
