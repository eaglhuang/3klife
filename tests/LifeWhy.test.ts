/**
 * LifeWhy 測試 — 原因代號 → 翻譯鍵與圖示；每個代號都有鍵、圖示、中文後備，
 * 且 i18n-requests 條目與後備文字一致。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { whyOf, LIFE_WHY_CODES, type LifeWhyIcon } from '../assets/scripts/core/life/LifeWhy';
import { LIFE_WHY_FALLBACK_ZH } from '../assets/scripts/ui/life/cocos/LifeWhyFallbackZh';

const ROOT = path.resolve(__dirname, '..');
const CODES: string[] = [
    'need.hunger', 'need.sleep', 'need.fun', 'need.social', 'need.gold',
    'trait.loyal', 'trait.brave', 'trait.wise', 'trait.playful',
    'relation.friend', 'relation.rival', 'relation.confidant', 'relation.spouse',
    'mood.low', 'mood.high',
    'story.drunk', 'story.drunk_trouble', 'story.stop_fight', 'story.thanks', 'story.apology',
    'story.jealous', 'story.lost_duel', 'story.rematch', 'story.gift', 'story.recall',
];
const ICONS: LifeWhyIcon[] = ['food', 'sleep', 'fun', 'fame', 'drink', 'anger', 'heart', 'sword', 'gift', 'sorry', 'coin', 'chat'];
const REQUEST_FILE = path.join(ROOT, 'i18n-requests', 'life-why-1223.json');
const FALLBACK_FILE = path.join(ROOT, 'assets', 'scripts', 'ui', 'life', 'cocos', 'LifeWhyFallbackZh.ts');
const CORE_FILE = path.join(ROOT, 'assets', 'scripts', 'core', 'life', 'LifeWhy.ts');

const baseKeyOf = (code: string): string => 'life.why.' + code.split('.').join('_');
const cjkCount = (s: string): number => (s.match(/[\u4e00-\u9fff]/g) || []).length;

interface RequestRow { key: string; zhTW: string; screen: string; maxWidth: number; note: string; zhCN?: string; en?: string; ja?: string }

export function createLifeWhySuite(): TestSuite {
    const suite = new TestSuite('LifeWhy (生活圈原因代號 → 翻譯鍵與圖示)');

    suite.test('代號清單：25 個（含存檔接續的 story.recall），與測試表完全相同', () => {
        assert.equals(CODES.join(), LIFE_WHY_CODES.join());
        assert.equals(25, LIFE_WHY_CODES.length);
    });

    suite.test('每個代號：key 為 life.why.<底線版>、圖示在 12 種之內', () => {
        for (let i = 0; i < CODES.length; i++) {
            const info = whyOf(CODES[i]);
            assert.isTrue(info !== null, `${CODES[i]} 有對應`);
            assert.equals(baseKeyOf(CODES[i]), info!.key, `${CODES[i]} 的鍵`);
            assert.isTrue(ICONS.indexOf(info!.icon) >= 0, `${CODES[i]} 圖示 ${info!.icon} 在清單內`);
        }
        assert.equals('life.why.need_hunger', whyOf('need.hunger')!.key);
        assert.equals('food', whyOf('need.hunger')!.icon);
        assert.equals('life.why.story_drunk_trouble', whyOf('story.drunk_trouble')!.key);
    });

    suite.test('未知代號回 null（含原型鏈名稱與空字串）', () => {
        assert.isTrue(whyOf('') === null);
        assert.isTrue(whyOf('need') === null);
        assert.isTrue(whyOf('need.hunger.x') === null);
        assert.isTrue(whyOf('constructor') === null);
        assert.isTrue(whyOf('__proto__') === null);
        assert.isTrue(whyOf('toString') === null);
    });

    suite.test('中文後備：每個代號 .0、.1 兩句，8～18 個中文字，無拉丁字母', () => {
        for (let i = 0; i < CODES.length; i++) {
            for (const n of [0, 1]) {
                const key = `${baseKeyOf(CODES[i])}.${n}`;
                const zh = LIFE_WHY_FALLBACK_ZH[key];
                assert.isTrue(typeof zh === 'string', `${key} 有後備文字`);
                const c = cjkCount(zh);
                assert.isTrue(c >= 8 && c <= 18, `${key} 中文字 ${c} 個：${zh}`);
                assert.isFalse(/[A-Za-z]/.test(zh), `${key} 不含英文字`);
            }
        }
        assert.equals(50, Object.keys(LIFE_WHY_FALLBACK_ZH).length, '後備總數 50（25 代號 × 2 句）');
    });

    suite.test('i18n-requests/life-why-1223.json：每個代號兩筆、欄位只有 key／zhTW／screen／maxWidth／note、鍵不重複', () => {
        const doc = JSON.parse(fs.readFileSync(REQUEST_FILE, 'utf8')) as { task: string; requests: RequestRow[] };
        assert.equals('life-why-1223', doc.task);
        assert.equals(50, doc.requests.length);
        const seen: Record<string, boolean> = {};
        for (let i = 0; i < doc.requests.length; i++) {
            const r = doc.requests[i];
            assert.isFalse(Object.prototype.hasOwnProperty.call(seen, r.key), `${r.key} 不重複`);
            seen[r.key] = true;
            assert.equals('key,maxWidth,note,screen,zhTW', Object.keys(r).sort().join(), `${r.key} 欄位`);
            assert.isTrue(r.zhCN === undefined && r.en === undefined && r.ja === undefined, `${r.key} 不帶其他語言`);
            assert.equals('life', r.screen, `${r.key} screen`);
            assert.isTrue(r.maxWidth > 0 && r.maxWidth >= cjkCount(r.zhTW), `${r.key} maxWidth 足夠`);
        }
    });

    suite.test('一致性：每個代號的鍵、圖示、後備文字、i18n-requests 條目都對得上', () => {
        const doc = JSON.parse(fs.readFileSync(REQUEST_FILE, 'utf8')) as { requests: RequestRow[] };
        const byKey: Record<string, RequestRow> = {};
        for (let i = 0; i < doc.requests.length; i++) byKey[doc.requests[i].key] = doc.requests[i];
        for (let i = 0; i < CODES.length; i++) {
            const base = whyOf(CODES[i])!.key;
            for (const n of [0, 1]) {
                const key = `${base}.${n}`;
                assert.isTrue(Object.prototype.hasOwnProperty.call(byKey, key), `${key} 有 i18n-requests 條目`);
                assert.equals(LIFE_WHY_FALLBACK_ZH[key], byKey[key].zhTW, `${key} 後備與申請文字一致`);
            }
        }
    });

    suite.test('core/life/LifeWhy.ts 不含中文字，也不 import cc', () => {
        // 註解可以寫中文，只檢查程式碼與字串
        const src = fs.readFileSync(CORE_FILE, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
        assert.equals(0, cjkCount(src), 'core 程式碼內不寫死中文');
        assert.isFalse(/from\s+['"]cc['"]/.test(src), '不 import cc');
    });

    return suite;
}
