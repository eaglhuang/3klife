/**
 * LifeStreetCamera.test.ts — 橫拿大街鏡頭（844×390）
 * 鎖住：人頭與路人 >= 44、路人不大於武將、直拿不動、約看半條街、各排店名牌上下滑都看得到、畫面框換算可逆。
 */
import { camMaxY, clampCamY, screenToWorldRect, streetCamZoom } from '../assets/scripts/ui/life/LifeStreetCamera';
import { bigHeadSize, longStreetFit, longStreetWorldWidth } from '../assets/scripts/ui/life/LifeStreetStyle';
import { streetMotionField } from '../assets/scripts/ui/life/LifeStreetMotion';
import { layoutStreet } from '../assets/scripts/ui/life/LifeStreetModel';
import type { StreetConfig } from '../assets/scripts/ui/life/LifeStreetModel';
import { passerbyDiameter } from '../assets/scripts/ui/civilian/CivilianStreetLayer';
import { clampPan } from '../assets/scripts/ui/life/LifeStreetPortrait';
import cfgJson from '../assets/resources/data/life-proto-street.json';
import mapJson from '../assets/resources/data/life-market-street.json';
import { assert, TestSuite } from './TestRunner';

export function createLifeStreetCameraSuite(): TestSuite {
    const suite = new TestSuite('LifeStreetCamera');
    const W = 844, H = 390;
    const k = streetCamZoom(W, H);
    const ww = longStreetWorldWidth(W, H);

    suite.test('橫拿人頭與路人都 >= 44，路人不大於武將；直拿不縮放', () => {
        assert.isTrue(bigHeadSize(H) * k >= 44, '武將頭');
        assert.isTrue(passerbyDiameter(W, H) * k >= 44, '路人頭');
        assert.isTrue(passerbyDiameter(W, H) <= bigHeadSize(H), '路人不大於武將');
        assert.isTrue(streetCamZoom(H, W) === 1, '直拿');
    });

    suite.test('一屏約半條街，可左右滑到兩端', () => {
        const seen = W / (ww * k);
        assert.isTrue(seen > 0.35 && seen < 0.65, `可見比例 ${seen}`);
        const max = clampPan(1e9, ww * k, W);
        assert.isTrue(Math.abs((-W / 2 - max) / k + ww / 2) < 1e-6, '滑到左端');
        const field = streetMotionField(layoutStreet(ww, H, cfgJson as unknown as StreetConfig), W, H, max, k);
        assert.isTrue(Math.abs(field.viewL + ww / 2) < 1e-6 && Math.abs(field.viewR - field.viewL - W / k) < 1e-6, '走動場地的可見範圍');
    });

    suite.test('上下滑到兩端，每家店名牌都進得了畫面', () => {
        const fit = longStreetFit(ww, H);
        const max = camMaxY(H, k);
        for (const s of (mapJson as unknown as { shops: { spot: string | null; label: number[] }[] }).shops) {
            if (!s.spot) continue;
            const y = (fit.y + s.label[1] * fit.k) * k;
            const on = [max, -max].some((camY) => y + camY > -H / 2 && y + camY < H / 2);
            assert.isTrue(on, `${s.spot} 看不到`);
        }
        assert.isTrue(clampCamY(1e9, H, k) === max && clampCamY(-1e9, H, k) === -max, '夾住');
    });

    suite.test('固定介面框換成街座標再換回來不走位', () => {
        const r = { x: 300, y: -180, w: 90, h: 44 };
        const q = screenToWorldRect(r, 120, 80, k);
        assert.isTrue(Math.abs(q.x * k + 120 - r.x) < 1e-6 && Math.abs(q.y * k + 80 - r.y) < 1e-6 && Math.abs(q.w * k - r.w) < 1e-6, '可逆');
    });

    return suite;
}
