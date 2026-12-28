/**
 * LandscapeStatusFloatAvoid.test.ts — 橫式戰場狀態字避開右上角敵城血條（PROG-2-12796）
 *
 * 橫拿時敵城血條在右上角；單位頭上的狀態字若往上飄會蓋到它，整條往下挪。
 * 直拿、平板、不在戰場：回 0，座標與改前相同。
 */
import { landscapeFoeBarDropDy, landscapeFoeBarRect, type LandscapeFloatFrameLike } from '../assets/scripts/battle/shared/LandscapeFloatAvoid';
import { TestSuite, assert } from './TestRunner';

function frame(orientation: string, withFoe = true): LandscapeFloatFrameLike {
    return {
        layout: { orientation, topBlocks: withFoe ? { foe: { x: 1000, y: 6, w: 300, h: 60 } } : undefined },
        unitsPerPx: 1,
        width: 1600,
        height: 720,
    };
}

export function createLandscapeStatusFloatAvoidSuite(): TestSuite {
    const suite = new TestSuite('LandscapeStatusFloatAvoid (橫式狀態字避開敵城血條 PROG-2-12796)');

    suite.test('橫式：敵城血條只取血條本身（x+8, y+6, 寬 w-70, 高 22），換成畫布座標', () => {
        const r = landscapeFoeBarRect(frame('landscape'));
        assert.isTrue(r !== null);
        // 血條 x 1008..1238（中心 1123）、y 12..34（中心 23）；畫布中心為原點、y 向上
        assert.equals(323, r!.x);
        assert.equals(337, r!.y);
        assert.equals(115, r!.halfW);
        assert.equals(11, r!.halfH);
    });

    suite.test('橫式：狀態字路徑會蓋到血條時往下挪，挪後路徑頂端落在血條下緣之下', () => {
        const dy = landscapeFoeBarDropDy(frame('landscape'), 323, 250, 40, 10, 85);
        assert.isTrue(dy < 0, '應該往下（負值）');
        // 血條下緣 = 337 - 11 - 6(margin) = 320；挪後頂端 = 250 + dy + 85 + 10 = 320
        assert.equals(320, 250 + dy + 85 + 10);
    });

    suite.test('橫式：不蓋到血條（橫向或縱向都分開）時不動', () => {
        assert.equals(0, landscapeFoeBarDropDy(frame('landscape'), 50, 250, 40, 10, 85), '橫向分開');
        assert.equals(0, landscapeFoeBarDropDy(frame('landscape'), 323, 400, 40, 10, 85), '縱向在血條上方');
    });

    suite.test('直式、無版面、無敵方區塊：回 0，跳字座標與改前相同', () => {
        assert.equals(null, landscapeFoeBarRect(frame('portrait')));
        assert.equals(null, landscapeFoeBarRect(frame('portrait', false)));
        assert.equals(null, landscapeFoeBarRect(null));
        assert.equals(0, landscapeFoeBarDropDy(frame('portrait'), 323, 250, 40, 10, 85));
        assert.equals(0, landscapeFoeBarDropDy(null, 323, 250, 40, 10, 85));
        assert.equals(0, landscapeFoeBarDropDy(frame('landscape', false), 323, 250, 40, 10, 85));
    });

    return suite;
}
