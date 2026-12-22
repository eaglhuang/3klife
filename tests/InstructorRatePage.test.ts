/**
 * InstructorRatePage.test.ts — 教官卡 personId 一致、編組不可同人、機率說明頁內容與版面（PROG-2-12618）
 */
import { assert, TestSuite } from './TestRunner';
import { cardsInPool, type InstructorCardsFile } from '../assets/scripts/core/gacha/InstructorCardCatalog';
import { findDuplicatePersonIds, canAddToFormation } from '../assets/scripts/core/gacha/InstructorFormation';
import { getPublicRateView, type InstructorGachaRules } from '../assets/scripts/core/gacha/InstructorGachaRules';
import {
    buildInstructorRatePage, checkRatePageLayout, findFreeSlot, instructorRatePageEnabled, rateEntrySize, rectsOverlap,
    RATE_PAGE_VIEWPORTS, type Rect,
} from '../assets/scripts/core/gacha/InstructorRatePage';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('fs') as typeof import('fs');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const path = require('path') as typeof import('path');
const DATA = path.resolve(__dirname, '../assets/resources/data');
function readJson<T>(f: string): T { return JSON.parse(fs.readFileSync(path.join(DATA, f), 'utf8')) as T; }

/** 名士類：沒有對應武將，personId 不在 generals.json（規格 §9 第 2 點） */
const NO_GENERAL_PERSON_IDS = new Set(['sima_hui', 'pang_degong', 'zheng_xuan', 'lu_zhi', 'ma_rong', 'guan_lu', 'sun_wu', 'sun_bin', 'wu_qi']);

export function createInstructorRatePageSuite(): TestSuite {
    const suite = new TestSuite('InstructorRatePage');
    const cards = readJson<InstructorCardsFile>('instructor-cards.json');
    const rules = readJson<InstructorGachaRules>('instructor-gacha-rules.json');
    const pool = cardsInPool(rules.pool, cards);
    const generalIds = new Set(readJson<Array<{ id: string }>>('generals.json').map((g) => g.id));

    suite.test('同名人物的 personId 必須相同（教官卡與紅顏卡）', () => {
        const byName = new Map<string, Set<string>>();
        for (const c of cards.cards) {
            // 卡名可能帶「·主題」後綴，取前面的人名
            const person = c.name.split('·')[0];
            const set = byName.get(person) ?? new Set<string>();
            if (c.personId) set.add(c.personId);
            byName.set(person, set);
        }
        byName.forEach((ids, name) => assert.isTrue(ids.size <= 1, `${name} 的 personId 不一致：${[...ids].join('、')}`));
        const idOf = (cardId: string): string | null => cards.cards.find((c) => c.cardId === cardId)?.personId ?? null;
        assert.equals(idOf('ICARD_ZHEN_MI'), idOf('ICARD_ZHEN_MI_HEROINE'));
        assert.equals(idOf('ICARD_CAI_WENJI'), idOf('ICARD_CAI_WENJI_HEROINE'));
        assert.equals(idOf('ICARD_HUANG_YUEYING'), idOf('ICARD_HUANG_YUEYING_HEROINE'));
    });

    suite.test('personId 對得到武將就必須是 generals.json 的 id（只有名士類例外）', () => {
        for (const c of cards.cards) {
            assert.isTrue(!!c.personId, `${c.cardId} 沒有 personId`);
            const id = c.personId as string;
            if (NO_GENERAL_PERSON_IDS.has(id)) { assert.isFalse(generalIds.has(id), `${id} 已有武將，不該列為例外`); continue; }
            assert.isTrue(generalIds.has(id), `${c.cardId} 的 personId ${id} 不在武將資料`);
        }
    });

    suite.test('同一 personId 的兩張卡不能同時編組', () => {
        assert.equals(0, findDuplicatePersonIds(['ICARD_ZHAO_YUN', 'ICARD_CAI_WENJI'], cards).length);
        const dup = findDuplicatePersonIds(['ICARD_ZHAO_YUN', 'ICARD_ZHAO_YUN_MENTOR', 'ICARD_CAI_WENJI'], cards);
        assert.equals(1, dup.length);
        assert.equals('zhao-yun', dup[0].personId);
        assert.equals(2, dup[0].cardIds.length);
        // 同一張卡重複傳入不算撞人；不認得的卡略過
        assert.equals(0, findDuplicatePersonIds(['ICARD_ZHAO_YUN', 'ICARD_ZHAO_YUN', 'NOPE'], cards).length);
        // 紅顏卡與教官卡同人也算撞人（統一 personId 後）
        assert.equals(1, findDuplicatePersonIds(['ICARD_CAI_WENJI', 'ICARD_CAI_WENJI_HEROINE'], cards).length);
        assert.isFalse(canAddToFormation(['ICARD_ZHAO_YUN'], 'ICARD_ZHAO_YUN_MENTOR', cards));
        assert.isTrue(canAddToFormation(['ICARD_ZHAO_YUN'], 'ICARD_CAI_WENJI', cards));
        assert.isTrue(canAddToFormation(['ICARD_ZHAO_YUN'], 'ICARD_ZHAO_YUN', cards));
    });

    suite.test('旗標預設關；網址或存值才開', () => {
        assert.isFalse(instructorRatePageEnabled(undefined));
        assert.isFalse(instructorRatePageEnabled('?foo=1'));
        assert.isTrue(instructorRatePageEnabled('?instructorRatePage=1'));
        assert.isFalse(instructorRatePageEnabled('?instructorRatePage=0', '1'));
        assert.isTrue(instructorRatePageEnabled('', 'on'));
    });

    suite.test('說明頁數字全來自規則檔：機率、單張機率、天井、碎片', () => {
        const none = (key: string): string => key; // 總檔沒有鍵時用後備字
        const page = buildInstructorRatePage(rules, pool, 12, none);
        const all = page.rows.map((r) => `${r.title}\n${r.detail}`).join('\n');
        const view = getPublicRateView(rules, pool);
        for (const r of view.rows) {
            assert.isTrue(all.includes(r.percentText), `缺 ${r.rarity} 機率 ${r.percentText}`);
            assert.isTrue(all.includes(r.perCardPercentText), `缺單張機率 ${r.perCardPercentText}`);
            assert.isTrue(all.includes(`${r.cardCount} 張`));
        }
        assert.isTrue(all.includes(`${rules.pity.hardPity} 抽`));
        assert.isTrue(all.includes(`還差 ${rules.pity.hardPity - 12} 抽`));
        assert.isTrue(all.includes('不含天井'));
        assert.isTrue(all.includes(`${rules.pity.tenPullMinRarity} 以上`));
        assert.isTrue(all.includes('教官券') && all.includes('靈玉'));
        assert.isTrue(all.includes('升一星'));
        const s = rules.star.shardsOnMaxDuplicate;
        assert.isTrue(all.includes(`SSR ${s.SSR}、SR ${s.SR}、R ${s.R}`));
        assert.isTrue(all.includes('不能換 SSR'));
        // 改規則數字，頁面跟著變（證明沒寫死）
        const changed = buildInstructorRatePage({ ...rules, pity: { ...rules.pity, hardPity: 77 } }, pool, 0, none);
        assert.isTrue(changed.rows.some((r) => r.title.includes('77 抽')));
        // 不知道目前累計時不顯示還差幾抽
        assert.isFalse(buildInstructorRatePage(rules, pool, null, none).rows.some((r) => r.detail.includes('還差')));
        // 文字函式有翻譯時用翻譯
        assert.equals('T', buildInstructorRatePage(rules, pool, null, (k) => (k === rules.textKeys.ratesTitle ? 'T' : k)).title);
    });

    suite.test('版面：直式 390x844、橫式 844x390、1280x720 不超出、不截字', () => {
        const page = buildInstructorRatePage(rules, pool, 49, (k) => k);
        for (const vp of RATE_PAGE_VIEWPORTS) {
            const problems = checkRatePageLayout(page, vp);
            assert.equals(0, problems.length, `${vp.name}：${problems.join('；')}`);
        }
        // 過長的字會被抓到（驗證檢查本身有效）
        const long = { ...page, rows: [{ title: '字'.repeat(80), detail: '' }] };
        assert.isTrue(checkRatePageLayout(long, RATE_PAGE_VIEWPORTS[1]).length > 0);
    });

    suite.test('入口鈕：在三種螢幕都找得到不重疊的空位；塞滿就不顯示', () => {
        for (const vp of RATE_PAGE_VIEWPORTS) {
            const portrait = vp.height > vp.width;
            const W = portrait ? 1080 : Math.round(1080 * vp.width / vp.height);
            const H = portrait ? Math.round(1080 * vp.height / vp.width) : 1080;
            const bounds: Rect = { x: 0, y: 0, w: W, h: H };
            // 模擬右欄幾個既有元件（資源列、詳情鈕、餘額列）
            const avoid: Rect[] = [
                { x: W - 570, y: H - 720, w: 540, h: 120 },
                { x: W - 160, y: 40, w: 129, h: 84 },
                { x: W - 560, y: 40, w: 375, h: 85 },
            ];
            const size = rateEntrySize(portrait);
            const slot = findFreeSlot(bounds, avoid, size, { x: W - 100, y: 80 });
            assert.isTrue(slot !== null, `${vp.name} 找不到空位`);
            const s = slot as Rect;
            assert.isTrue(s.x >= 0 && s.y >= 0 && s.x + s.w <= W && s.y + s.h <= H, `${vp.name} 超出畫面`);
            assert.isFalse(avoid.some((r) => rectsOverlap(s, r)), `${vp.name} 與既有元件重疊`);
        }
        assert.isTrue(findFreeSlot({ x: 0, y: 0, w: 300, h: 200 }, [{ x: 0, y: 0, w: 300, h: 200 }], { w: 100, h: 50 }, { x: 0, y: 0 }) === null);
    });

    return suite;
}
