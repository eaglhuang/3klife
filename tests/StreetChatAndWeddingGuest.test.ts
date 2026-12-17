/**
 * StreetChatAndWeddingGuest.test.ts — 大街「走過去聊」與喜宴「賓客互動」小窗版面（PM 12/17，巡檢-2149）
 */
import { assert, TestSuite } from './TestRunner';
import { checkUxScreen, UX_TEST_SIZES } from './coreux/uxScreenCheck';
import { streetChatScreen, type StreetChatView } from '../assets/scripts/ui/coreux/StreetChatLayout';
import { weddingGuestWindow, type WeddingGuestView } from '../assets/scripts/ui/coreux/WeddingGuestLayout';

const street: StreetChatView = {
    title: '大街', sub: '走過去聊', walkTitle: '1 走過去', walkHint: '往人那邊走過去，就能聊',
    chatTitle: '2 聊', speaker: '賣布人', line: '今天的布料新到，要不要看看？', chatLabel: '聊', backLabel: '返回',
};
const wedding: WeddingGuestView = {
    title: '賓客・甜甜', line: '恭喜恭喜，祝你們白頭偕老！',
    actions: [{ action: 'bless', label: '祝賀' }, { action: 'toast', label: '敬酒' }, { action: 'chat', label: '聊天' }],
    closeLabel: '離開',
};

export function createStreetChatAndWeddingGuestSuite(): TestSuite {
    const suite = new TestSuite('StreetChatAndWeddingGuest（大街走過去聊、喜宴賓客小窗）');
    suite.test('大街走過去聊：各尺寸無出界、重疊、太小', () => {
        for (const s of UX_TEST_SIZES) {
            const { frame, items } = streetChatScreen(s.w, s.h, street, s.insets);
            { const e = checkUxScreen(s, frame, items); assert.equals(e.length, 0, `${s.w}×${s.h} ${e.slice(0, 3).join(" | ")}`); }
        }
    });
    suite.test('喜宴賓客小窗：各尺寸無出界、重疊、太小', () => {
        for (const s of UX_TEST_SIZES) {
            const { frame, items } = weddingGuestWindow(s.w, s.h, wedding, s.insets);
            { const e = checkUxScreen(s, frame, items); assert.equals(e.length, 0, `${s.w}×${s.h} ${e.slice(0, 3).join(" | ")}`); }
        }
    });
    suite.test('喜宴小窗有三顆互動鈕與離開鈕', () => {
        const { items } = weddingGuestWindow(1920, 1080, wedding);
        const names = items.filter((i) => i.k === 'button').map((i) => (i as { action: string }).action);
        assert.equals(names.join(','), 'bless,toast,chat,close', '鈕的順序');
    });
    return suite;
}
