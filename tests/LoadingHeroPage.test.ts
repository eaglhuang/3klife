// 載入頁（1227-a）：只留四樣、藏起未定案的詞、直橫字不蓋武將
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import { asAdults } from './AdultFixture';
import { LOADING_HERO, loadingClamp, loadingHasText, loadingHeroLayout, loadingHeroText, pickLoadingHint, type LoadingBox } from '../assets/scripts/ui/loading/LoadingHeroModel';
import { estimateTextWidth } from '../assets/scripts/ui/core/PremiumKitLogic';

export function createLoadingHeroPageSuite(): TestSuite {
    const suite = new TestSuite('LoadingHeroPage');
    const read = (p: string): string => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');
    const overlap = (a: LoadingBox, b: LoadingBox): boolean => Math.abs(a.x - b.x) * 2 < a.w + b.w - 0.01 && Math.abs(a.y - b.y) * 2 < a.h + b.h - 0.01;

    suite.test('直橫：立繪和字板不重疊、都在安全區內、字至少 18', () => {
        assert.isTrue(LOADING_HERO.text >= 18);
        for (const [w, h] of [[375, 731], [360, 560], [718, 354], [640, 320]]) {
            const l = loadingHeroLayout(w, h);
            assert.isFalse(overlap(l.hero, l.panel), `${w}x${h}`);
            assert.isTrue(l.hero.w >= 150 && l.hero.h >= 150, `${w}x${h} 立繪太小 ${l.hero.w}x${l.hero.h}`);
            for (const b of [l.hero, l.panel]) assert.isTrue(Math.abs(b.x) + b.w / 2 <= w / 2 + 0.01 && Math.abs(b.y) + b.h / 2 <= h / 2 + 0.01, `${w}x${h} 出界`);
            for (const b of [l.name, l.title, l.quote, l.hint, l.bar, l.percent]) assert.isTrue(Math.abs(b.y - l.panel.y) + b.h / 2 <= l.panel.h / 2 + 0.01, `${w}x${h} 字出板`);
        }
    });

    suite.test('每位武將都有台詞；沒有台詞才用生平一小段', () => {
        const lines = (JSON.parse(read('assets/resources/data/general-gacha-lines.json')) as { lines: Record<string, string> }).lines;
        const raw = JSON.parse(read('assets/resources/data/generals.json')) as unknown;
        const all = (Array.isArray(raw) ? raw : (raw as { data: unknown[] }).data) as Array<{ id: string; title?: string; historicalQuip?: string }>;
        assert.equals('', all.filter((g) => !loadingHeroText(g, lines).quote).map((g) => g.id).join());
        assert.equals('生平', loadingHeroText({ id: 'x', historicalQuip: '生平' }, lines).quote);
        assert.equals('常山趙子龍', loadingHeroText({ id: 'zhao-yun', title: '【常山趙子龍】' }, lines).title);
    });

    suite.test('小提示不出現命鏡、命紋等詞；長字用刪節號不縮字', () => {
        const tips = JSON.parse(read('assets/resources/ui-spec/content/bloodline-mirror-loading-tips-v1.json'));
        for (let i = 0; i < 40; i++) {
            const tip = pickLoadingHint(tips, () => i / 40);
            assert.isTrue(!!tip && !/命鏡|命紋|命格|命相|英靈|未持有/.test(tip), tip);
        }
        assert.equals('短', loadingClamp('短', 300, 2, estimateTextWidth));
        const long = loadingClamp('長'.repeat(100), 300, 2, estimateTextWidth);
        assert.isTrue(long.endsWith('…') && estimateTextWidth(long, 18) <= 600);
    });

    suite.test('其他語系沒有台詞稱號提示：那幾塊不佔位，名字與進度照舊', () => {
        assert.isTrue(loadingHasText('zh-TW'));
        assert.isFalse(loadingHasText('en') || loadingHasText('ja') || loadingHasText('zh-CN'));
        const none = { title: false, quote: false, hint: false };
        for (const [w, h] of [[375, 731], [718, 354]]) {
            const l = loadingHeroLayout(w, h, none);
            assert.isTrue(l.panel.h < loadingHeroLayout(w, h).panel.h / 2 && l.quote.h === 0 && l.hint.h === 0);
            for (const b of [l.name, l.bar, l.percent]) assert.isTrue(Math.abs(b.y - l.panel.y) + b.h / 2 <= l.panel.h / 2 + 0.01, `${w}x${h}`);
        }
    });

    return asAdults(suite); // 這組測台詞內容，年齡另見 MinorLineGate.test
}
