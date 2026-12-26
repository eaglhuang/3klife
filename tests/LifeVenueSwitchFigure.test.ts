/**
 * LifeVenueSwitchFigure — 選中一人後點另一人直接換人；點空白、卡片、原本那位只關選單
 * 由 run-cli.ts 自動蒐集 create*Suite()。
 */
import { assert, TestSuite } from './TestRunner';
import { LifeProtoScene } from '../assets/scripts/ui/life/cocos/LifeProtoScene';

export function createLifeVenueSwitchFigureSuite(): TestSuite {
    const suite = new TestSuite('LifeVenueSwitchFigure (選中後換人)');
    const call = (LifeProtoScene.prototype as unknown as Record<string, (...a: unknown[]) => boolean>).switchFigure;
    // 畫面 1080×1920；左半是 A、右半是 B、下緣 300 是狀態卡
    const run = (uiX: number, uiY: number, shop = true, fromX = uiX): { handled: boolean; opened: string[] } => {
        const opened: string[] = [];
        const self = {
            w: 1080,
            h: 1920,
            isShopInterior: () => shop,
            venueCardAt: { card: { x: -540, y: -960, w: 1080, h: 300 } },
            venueCard: { selectedId: 'A' },
            venueFigures: { pickAt: (x: number, y: number) => (y > 500 ? null : x < 0 ? 'A' : 'B') },
            onVenueFigureTap: (id: string) => opened.push(id),
            // 左緣一格頭像 C，下面也疊著小人 A；右下是信封鈕，疊在 B 身上
            avatarColumn: { pickAt: (x: number, y: number) => (x < -400 && y > 0 && y < 200 ? 'C' : null), onArrow: (x: number, y: number) => x < -400 && y >= 200 && y < 300 },
            onAvatarTap: (id: string) => opened.push(`頭像${id}`),
            mailRect: { x: 340, y: 100, w: 150, h: 150 },
            // 右上角疊在 B 身上的一顆鈕
            venueCardObstacles: () => [{ x: 340, y: 340, w: 200, h: 100 }],
        };
        const handled = call.call(self, { getUILocation: () => ({ x: uiX, y: uiY }), getUIStartLocation: () => ({ x: fromX, y: uiY }) });
        return { handled, opened };
    };

    suite.test('點另一人：直接換成那個人', () => {
        const r = run(900, 900);
        assert.isTrue(r.handled);
        assert.equals('B', r.opened.join());
    });

    suite.test('點頭像欄的人：一下就換，蓋在小人上時算頭像', () => {
        const r = run(60, 1060);
        assert.isTrue(r.handled);
        assert.equals('頭像C', r.opened.join());
    });

    suite.test('點空白、原本那位、狀態卡上、鈕上、信封上、拖曳後放開、不在店裡：不換人（只關選單）', () => {
        for (const r of [run(900, 1800), run(100, 900), run(900, 100), run(980, 1340), run(960, 1110), run(60, 1210), run(900, 900, true, 400), run(900, 900, false)]) {
            assert.isFalse(r.handled);
            assert.equals('', r.opened.join());
        }
    });

    return suite;
}
