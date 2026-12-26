// 開場信整頁（1227-b）：字級下限、長信不縮字、面板接上整頁
import { TestSuite, assert } from './TestRunner';
import { OPENING_LETTER_PAGE, openingLetterTextHeight } from '../assets/scripts/core/systems/OpeningLetter';
import { estimateTextWidth } from '../assets/scripts/ui/core/PremiumKitLogic';
import { LobbyOpeningPanels, type LobbyOpeningPanelPorts } from '../assets/scripts/ui/core/LobbyOpeningPanels';

export function createOpeningLetterPageSuite(): TestSuite {
    const suite = new TestSuite('OpeningLetterPage');

    suite.test('內文至少 18、按鈕至少 48；高度隨字數與寬度長，不靠縮字', () => {
        assert.isTrue(OPENING_LETTER_PAGE.body >= 18 && OPENING_LETTER_PAGE.button >= 48);
        const short = openingLetterTextHeight(['短'], 300, estimateTextWidth);
        const long = openingLetterTextHeight(['長'.repeat(200), '長'.repeat(200)], 300, estimateTextWidth);
        assert.equals(2 * OPENING_LETTER_PAGE.line, short);
        // 400 字、每行最多 15 字：至少 27 行
        assert.isTrue(long >= 27 * OPENING_LETTER_PAGE.line);
        assert.isTrue(openingLetterTextHeight(['長'.repeat(200)], 600, estimateTextWidth) < openingLetterTextHeight(['長'.repeat(200)], 300, estimateTextWidth));
    });

    suite.test('面板開信時掛整頁一次，再刷新只提到前面；按下後收掉並記已讀', async () => {
        const log: string[] = [];
        let close = (): void => undefined;
        let seen = false;
        const ports = {
            session: () => ({ get openingLetter() { return { seen }; }, markOpeningLetterSeen: async () => { seen = true; } }),
            isNewPlayer: () => false,
            bringToFront: () => undefined,
            openingLetterText: () => ({ title: '信', body: '內文', button: '好' }),
            openingLetterPage: (_host: unknown, _text: unknown, onClose: () => void) => {
                log.push('mount');
                close = onClose;
                return { front: () => log.push('front'), destroy: () => log.push('destroy') };
            },
        } as unknown as LobbyOpeningPanelPorts;
        const panels = new LobbyOpeningPanels(ports);
        Object.assign(panels, { _openingLetterHost: { node: { active: false }, binder: null } });
        panels.refreshOpeningLetter();
        panels.refreshOpeningLetter();
        close();
        await Promise.resolve();
        assert.equals('mount,front,destroy', log.join());
        assert.isTrue(seen);
    });

    return suite;
}
