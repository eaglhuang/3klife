import { TestSuite, assert } from './TestRunner';
import { camMatchWorldSize, clampPan, LANDSCAPE_WALK_BOTTOM, LANDSCAPE_WALK_TOP, LANDSCAPE_WORLD_H, LANDSCAPE_WORLD_W, portraitStreetWidth, shopsOffRight, squeezeToWalkBand, PORTRAIT_WALK_BOTTOM, PORTRAIT_WALK_TOP, STREET_PORTRAIT_CAM_MATCH_LANDSCAPE_HEIGHT } from '../assets/scripts/ui/life/LifeStreetPortrait';
import signsJson from '../assets/resources/data/life-building-signs.json';

export function createLifeStreetPortraitSuite(): TestSuite {
    const suite = new TestSuite('LifeStreetPortrait');
    const W = 390;
    const H = 844;
    const ww = portraitStreetWidth(W, H);

    suite.test('直拿時街比螢幕寬、橫拿不變；左右滑夾在兩端', () => {
        assert.isTrue(ww > W * 1.9);
        assert.equals(1280, portraitStreetWidth(1280, 720));
        assert.equals((ww - W) / 2, clampPan(1e9, ww, W));
        assert.equals(-(ww - W) / 2, clampPan(-1e9, ww, W));
        assert.equals(0, clampPan(50, 1280, 1280));
    });

    suite.test('直屏攝影機開關預設關；開了世界尺寸＝橫屏尺寸，直拿左右仍可滑且不露邊', () => {
        assert.isFalse(STREET_PORTRAIT_CAM_MATCH_LANDSCAPE_HEIGHT);
        const cam = camMatchWorldSize();
        assert.equals(LANDSCAPE_WORLD_W, cam.w);
        assert.equals(LANDSCAPE_WORLD_H, cam.h);
        assert.isTrue(cam.w > W);
        assert.equals((cam.w - W) / 2, clampPan(1e9, cam.w, W));
        assert.equals(0, clampPan(0, cam.w, W));
    });

    suite.test('五家店都有直式招牌與店門：不出框、店門互不重疊、手機上點得到', () => {
        const { signs, portraitSigns } = signsJson.storefronts;
        assert.equals(signs.map((s) => s.venueId).join(), portraitSigns.map((s) => s.venueId).join());
        const doors = portraitSigns.map((s) => s.door);
        doors.forEach((d, i) => {
            assert.isTrue(d.x - d.w / 2 >= 0 && d.x + d.w / 2 <= 1 && d.y - d.h / 2 >= PORTRAIT_WALK_TOP && d.y + d.h / 2 <= 1);
            assert.isTrue(d.w * ww >= 44 && d.h * H >= 44);
            if (i > 0) assert.isTrue(doors[i - 1].x + doors[i - 1].w / 2 <= d.x - d.w / 2 + 1e-3);
        });
    });

    suite.test('走動範圍壓在石板路帶；一開始右邊還有店、滑到底就沒有', () => {
        const rect = { x: 0, y: -H * 0.4, w: 100, h: H * 0.8 };
        const out = squeezeToWalkBand({ portrait: true, cols: 1, rows: 1, headH: 20, ground: rect, cells: [{ sceneId: 'a', index: 0, cell: rect, building: rect, yard: rect }] }, H);
        assert.isTrue(Math.abs(out.ground.y - (-H / 2 + H * PORTRAIT_WALK_BOTTOM)) < 1e-6);
        assert.isTrue(Math.abs(out.cells[0].cell.y + out.cells[0].cell.h - (-H / 2 + H * PORTRAIT_WALK_TOP)) < 1e-6);
        const xs = signsJson.storefronts.portraitSigns.map((s) => s.x);
        assert.isTrue(shopsOffRight(xs, ww, W, (ww - W) / 2) >= 2);
        assert.equals(0, shopsOffRight(xs, ww, W, -(ww - W) / 2));
    });

    suite.test('橫式走動帶上緣低於最低的招牌（頭像不蓋招牌）', () => {
        const lowest = Math.min(...signsJson.storefronts.signs.map((s) => s.y - s.h / 2));
        assert.isTrue(LANDSCAPE_WALK_TOP + 0.12 <= lowest + 1e-9);
        assert.isTrue(LANDSCAPE_WALK_BOTTOM < LANDSCAPE_WALK_TOP);
    });

    return suite;
}
