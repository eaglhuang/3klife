/** GiftHint.test.ts — 送禮窗喜好提示（?giftHint=1）。 */
import { assert, TestSuite } from './TestRunner';
import { giftHintEnabled, giftHintText } from '../assets/scripts/ui/coreux/GiftHint';
import { streetGiftScreen, type StreetGiftView } from '../assets/scripts/ui/coreux/StreetTalkLayout';
import prefsJson from '../assets/resources/data/life-profile.json';

const taste = { likes: ['tag_wine', 'tag_book', 'tag_tea'], dislikes: ['tag_gambling', 'tag_meat'] };

export function createGiftHintSuite(): TestSuite {
    const suite = new TestSuite('GiftHint (送禮喜好提示)');

    suite.test('開關只在預覽版；好感 30 露一項、60 露全部；酒與賭具不提', () => {
        assert.isTrue(giftHintEnabled(true, '?giftHint=1'));
        assert.isFalse(giftHintEnabled(false, '?giftHint=1'));
        assert.isTrue(giftHintText('x', 29, undefined, taste) === null);
        assert.equals('好像喜歡典籍', giftHintText('x', 30, undefined, taste));
        assert.equals('喜歡：典籍、茶品　不喜歡：肉食', giftHintText('x', 60, undefined, taste));
        assert.isTrue(giftHintText('x', 90, undefined, { likes: ['tag_wine'], dislikes: [] }) === null);
    });

    suite.test('現有武將資料讀得到喜好', () => {
        const id = Object.keys((prefsJson as unknown as { generals: Record<string, unknown> }).generals)[0];
        assert.isTrue((giftHintText(id.replace(/_/g, '-'), 100) ?? '').startsWith('喜歡：'), id);
    });

    suite.test('直橫向：提示在名字下方，不壓到清單', () => {
        const view: StreetGiftView = {
            toLabel: '送禮給', name: '甲', headId: 'x', works: [{ uid: 'w', label: '作品' }], selected: null, page: 0, hint: '喜歡：書冊',
            listLabel: '手上的作品', emptyLabel: '-', makeLabel: '-', sendLabel: '送出', backLabel: '返回',
        };
        for (const [w, h] of [[390, 844], [844, 390]]) {
            const items = streetGiftScreen(w, h, view).items as unknown as { k: string; text?: string; y: number; h: number }[];
            const hint = items.find((i) => i.text === '喜歡：書冊')!;
            const list = items.find((i) => i.text === '手上的作品')!;
            assert.isTrue(hint.y + hint.h <= list.y, `${w} 重疊`);
        }
    });

    return suite;
}
