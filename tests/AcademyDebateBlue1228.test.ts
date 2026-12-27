// 清談大會直拿：藍白風、空框不出、牌不丟、字不小於 18
import { TestSuite, assert } from './TestRunner';
import { academyMobilePanelScreen } from '../assets/scripts/ui/coreux/AcademyMobilePanels';

export function createAcademyDebateBlue1228Suite(): TestSuite {
    const suite = new TestSuite('AcademyDebateBlue1228');
    const NONE = { left: 0, right: 0, top: 0, bottom: 0 };
    const card = (i: number) => ({ action: `card:${i}`, label: `策名${i}\n2★ 辯力 20`, effect: '', enabled: true, picked: i === 0 });
    const screen = (body: string, h: number) => {
        const panel = {
            title: '清談大會：選 3 張策論牌（已選 0 張）', body, cards: [0, 1, 2, 3, 4].map(card),
            buttons: [{ action: 'debate', label: '開講', enabled: false }, { action: 'skip', label: '略過', enabled: true }],
        };
        const ex = { panel, courses: [] } as never;
        return academyMobilePanelScreen(375, h, NONE, {} as never, ex, { courses: [], studentArtId: 'mock-student', studentName: '學員' } as never,
            { art: { sceneOf: () => [], studentHeroOf: () => [], studentShadowOf: () => '' } as never, lookup: (k: string) => k, helpOpen: false, helpTitle: '', helpBody: '', helpClose: '' })!;
    };

    suite.test('沒有內容就不畫說明框；五張牌都在、不出畫面', () => {
        for (const h of [640, 812]) {
            const s = screen('', h);
            const cards = s.regions.filter((r) => r.name.startsWith('MobileCard'));
            assert.equals(5, cards.length, String(h));
            for (const r of s.regions) assert.isTrue(r.rect.y + r.rect.h <= s.frame.h && r.rect.x + r.rect.w <= s.frame.w, `${h} ${r.name} ${JSON.stringify(r.rect)} ${s.frame.w}x${s.frame.h}`);
            const panel0 = s.regions.find((r) => r.name === 'MobilePanel0')!;
            assert.isTrue(cards[4].rect.y + cards[4].rect.h <= panel0.rect.y, '牌和底部按鈕不重疊');
        }
        assert.equals(screen('', 812).items.filter((i) => i.k === 'box').length + 1, screen('有紀錄', 812).items.filter((i) => i.k === 'box').length);
    });

    suite.test('不用舊棕樣式、字不小於 18', () => {
        for (const item of screen('', 812).items) {
            if (item.k === 'button') assert.isTrue(!!item.paint && (item.size ?? 0) >= 18, item.name);
            if (item.k === 'text') assert.isTrue(item.size >= 18 && !!item.tint, item.text);
        }
    });

    return suite;
}
