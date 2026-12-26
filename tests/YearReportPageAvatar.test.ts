/**
 * YearReportPageAvatar.test.ts — 年報整頁列的頭像框不畫頭像下方小名字（句子裡已有名字）
 *
 * 只測純函式 yearReportAvatarView：name 一律關掉；其餘欄位（generalId、稀有度、性別）照舊傳入。
 */
import { assert, TestSuite } from './TestRunner';
import { yearReportAvatarView } from '../assets/scripts/ui/components/YearReportPage';

export function createYearReportPageAvatarSuite(): TestSuite {
    const suite = new TestSuite('YearReportPageAvatar (年報列頭像不畫小名字)');

    suite.test('人物資料帶名字時，頭像視圖的 name 為 null', () => {
        const view = yearReportAvatarView('g1', { rarityTier: 'gold', gender: '女', name: '張三' } as never);
        assert.equals(null, view.name as null);
    });

    suite.test('人物資料不存在時仍回傳頭像視圖，name 為 null', () => {
        const view = yearReportAvatarView('g2', undefined);
        assert.equals('g2', view.generalId as string);
        assert.equals(null, view.name as null);
    });

    suite.test('其餘欄位照舊傳入（generalId、稀有度、性別）', () => {
        const view = yearReportAvatarView('g3', { rarityTier: 'gold', gender: '女' });
        assert.equals('g3', view.generalId as string);
        assert.equals('gold', view.rarityTier as string);
        assert.equals('女', view.gender as string);
    });

    return suite;
}
