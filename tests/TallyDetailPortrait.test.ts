/** TallyDetailPortrait.test.ts — portrait tally detail content and geometry */
import { assert, TestSuite } from './TestRunner';
import { GeneralLifecycleClass } from '../assets/scripts/core/models/GeneralLifecycle';
import type { SpiritCard } from '../assets/scripts/core/models/SpiritCard';
import { layoutTallyDetail, spiritDetailContent, tallyDetailContent } from '../assets/scripts/ui/core/TallyDetailPortraitModel';
import type { TallyCardData } from '../assets/scripts/shared/TallyCardContract';

const DATA: TallyCardData = {
    unitType: 'cavalry', unitName: '白馬義從', unitSub: '騎兵虎符', atk: 86, def: 62, hp: 900, spd: 95, cost: 30,
    rarity: 'epic', stars: '★★★★', traits: ['衝鋒'], abilities: [], desc: '機動突擊的白馬騎隊。',
    source: { faction: '群雄', origin: '名將虎符', obtainHint: '名將池轉蛋' },
    lore: { title: '白馬義從', body: '公孫瓚麾下的精銳白馬騎兵。' },
};

const SPIRIT: SpiritCard = {
    uid: 'zhao-yun', name: '趙雲', faction: 'shu', characterCategory: 'military', rarityTier: 'legendary',
    gene_refs: [], ep_snapshot: 0, deathContext: { battleId: 'b', cause: 'age', season: 1, year: 229 },
    archivedAt: 0, lifecycleClass: GeneralLifecycleClass.Historical, resurrectionEligible: true, parentUids: ['', ''], bloodlineLevel: 3,
};

export function createTallyDetailPortraitSuite(): TestSuite {
    const suite = new TestSuite('TallyDetailPortrait (直屏虎符詳情)');

    suite.test('數值讀卡片資料，典故不在區塊內，空區塊不畫', () => {
        const content = tallyDetailContent(DATA, { traits: 'T', abilities: 'A', summary: 'S' });
        assert.equals('86,62,900,95,30', content.stats.map((s) => s.value).join(','));
        assert.equals('T,S', content.sections.map((s) => s.title).join(','));
        assert.isTrue(!content.sections.some((s) => s.lines.join().includes('公孫瓚')));
        assert.equals('公孫瓚麾下的精銳白馬騎兵。', content.lore?.body);
    });

    suite.test('英靈卡：血脈行讀卡片；沒有虎符時只給提示句', () => {
        const headings = { traits: 'T', abilities: 'A', summary: 'S' };
        const bare = spiritDetailContent(SPIRIT, null, headings, 'none');
        assert.equals('趙雲｜229 年', bare.sub);
        assert.isTrue(bare.note.startsWith('血脈等級 3'));
        assert.equals(0, bare.stats.length);
        assert.equals('none', bare.sections[0].lines.join());
        assert.isTrue(bare.lore === null);
        const linked = spiritDetailContent(SPIRIT, DATA, headings, 'none');
        assert.equals('白馬義從', linked.sections.find((s) => s.title === 'S')?.lines[0]);
        assert.equals(5, linked.stats.length);
    });

    for (const height of [1920, 2337]) {
        suite.test(`${height} 高：區塊不重疊、避開安全區、按鈕達 44 css`, () => {
            const content = tallyDetailContent(DATA, { traits: 'T', abilities: 'A', summary: 'S' });
            const layout = layoutTallyDetail({
                width: 1080, height, safeTop: 120, safeBottom: 90, hasStats: true, hasButton: true, sections: content.sections,
            });
            const button = layout.button!;
            const stack = [layout.art, layout.stats!, ...layout.sections, button];
            for (let i = 1; i < stack.length; i++) {
                assert.isTrue(stack[i].y + stack[i].height / 2 <= stack[i - 1].y - stack[i - 1].height / 2);
            }
            assert.isTrue(button.y - button.height / 2 >= -height / 2 + 90);
            assert.isTrue(layout.close.y + layout.close.height / 2 <= height / 2 - 120);
            assert.isTrue(button.height >= 123 && layout.close.width >= 123);
        });
    }

    suite.test('橫式：圖在左、數值與文字在右，全部在畫面內且不重疊', () => {
        const line = { title: '兵種特性', lines: ['衝鋒時傷害提高。'] };
        const l = layoutTallyDetail({ width: 2340, height: 1080, safeTop: 20, safeBottom: 40, hasStats: true, hasButton: true, sections: [line, line] });
        const right = [l.stats!, ...l.sections, l.button!];
        for (const cell of right) assert.isTrue(cell.x - cell.width / 2 >= l.art.x + l.art.width / 2);
        for (const cell of [l.art, ...right]) assert.isTrue(cell.y - cell.height / 2 >= -500);
        for (let i = 1; i < right.length; i++) assert.isTrue(right[i].y + right[i].height / 2 <= right[i - 1].y - right[i - 1].height / 2);
        assert.isTrue(l.sections.every((c) => c.height >= 100));
    });

    return suite;
}
