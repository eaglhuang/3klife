/**
 * LifeStreetBleed1228.test.ts — 大街直拿邊底圖（與大廳同一支 sendHallBleed）
 * 鎖住：長街底圖的邊用 street-bleed/ 當季圖；進出大街三次每次都對；離開後收掉（null），不殘留。
 */
import * as fs from 'fs';
import * as path from 'path';
import { sendHallBleed, streetBleedState, STREET_BLEED_DIR } from '../assets/scripts/ui/core/HallBleed';
import { assert, TestSuite } from './TestRunner';

type Call = unknown;

function installFrame(): Call[] {
    const calls: Call[] = [];
    (globalThis as unknown as { window?: unknown }).window = {
        __uiFrame: { setHallBleed: (state: Call) => { calls.push(state); } },
    };
    return calls;
}

export function createLifeStreetBleed1228Suite(): TestSuite {
    const suite = new TestSuite('LifeStreetBleed1228');
    const view = { width: 390, height: 844 };
    const bg = { width: 390, height: 1500, y: 0 };
    const root = path.join(__dirname, '..');

    suite.test('大街邊底圖走 street-bleed/，四季都有對應名稱', () => {
        const s = streetBleedState(view, bg, 2);
        assert.isTrue(!!s, '有狀態');
        assert.equals(STREET_BLEED_DIR, s!.dir);
        assert.equals('summer', s!.season);
        assert.equals(0, s!.shade);
    });

    suite.test('量不到大小或季節不合法回 null', () => {
        assert.isTrue(streetBleedState(view, { width: 0, height: 10, y: 0 }, 1) === null, '寬 0');
        assert.isTrue(streetBleedState(view, bg, 9) === null, '季節不合法');
    });

    suite.test('進出大街三次，每次送出的邊底圖都對，離開後收掉', () => {
        const calls = installFrame();
        for (let i = 0; i < 3; i++) {
            sendHallBleed(streetBleedState(view, bg, 3));
            const enter = calls[calls.length - 1] as { season: string; dir: string } | null;
            assert.isTrue(!!enter, `第 ${i + 1} 次進大街有送`);
            assert.equals(STREET_BLEED_DIR, enter!.dir);
            assert.equals('autumn', enter!.season);
            sendHallBleed(null);
            assert.isTrue(calls[calls.length - 1] === null, `第 ${i + 1} 次離開後收掉`);
        }
        assert.equals(6, calls.length);
    });

    suite.test('大街換季後重送當季圖', () => {
        const calls = installFrame();
        sendHallBleed(streetBleedState(view, bg, 3));
        sendHallBleed(streetBleedState(view, bg, 4));
        assert.equals('winter', (calls[calls.length - 1] as { season: string }).season);
    });

    suite.test('大街與大廳走同一支 sendHallBleed，frame 依 dir 選圖資料夾', () => {
        const scene = fs.readFileSync(path.join(root, 'assets/scripts/ui/life/cocos/LifeProtoScene.ts'), 'utf8');
        assert.contains(scene, "import { sendHallBleed, streetBleedState } from '../../core/HallBleed';");
        assert.contains(scene, "step('streetBleed', () => this.releaseStreetBleed());");
        const frame = fs.readFileSync(path.join(root, 'build-templates/web-desktop/responsive-frame.js'), 'utf8');
        assert.contains(frame, "const dir = state.dir || 'hall-bleed/';");
    });

    return suite;
}
