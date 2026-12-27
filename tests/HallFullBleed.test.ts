// @spec-source → 總PM 12/27 15:50：大廳背景鋪到最上最下、直拿資源列五格
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import { coversHallBleed, hallBleedState, sendHallBleed } from '../assets/scripts/ui/core/HallBleed';
import { hallBgPortraitRect } from '../assets/scripts/core/systems/HallBackgroundFit';

const read = (p: string): string => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');

export function createHallFullBleedSuite(): TestSuite {
    const suite = new TestSuite('HallFullBleed（大廳上下黑邊與直拿五格資源）');
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const shell = require('../build-templates/web-desktop/responsive-frame');

    suite.test('背景位置換成比例，外框算出的主圖貼著畫布、上下鏡射接滿安全區', () => {
        const view = { width: 1080, height: 1975 };
        const bg = hallBgPortraitRect(view.width, view.height, 1);
        const state = hallBleedState(view, bg, 4, false)!;
        assert.equals('winter', state.season);
        const insets = { left: 0, right: 0, bottom: 34, top: 77 };
        const [head, above, foot, below] = shell.hallBleedBoxes(state, { width: 390, height: 852 }, insets);
        assert.equals('top,top,bottom,bottom', [head, above, foot, below].map((box: any) => box.part).join(','));
        assert.isTrue(above.flip && Math.abs(above.top + above.height - head.top) < 0.01 && above.top <= 0, '上緣蓋滿');
        assert.isTrue(below.flip && Math.abs(below.top - (foot.top + foot.height)) < 0.01 && below.top + below.height >= 852, '下緣蓋滿');
    });

    suite.test('上緣留白改回 50、安全區 59 的機型也蓋得滿', () => {
        const state = hallBleedState({ width: 1080, height: 1950 }, { ...hallBgPortraitRect(1080, 1950, 1) }, 4, false)!;
        const [head, above] = shell.hallBleedBoxes(state, { width: 393, height: 852 }, { left: 0, right: 0, top: 109, bottom: 34 });
        assert.isTrue(above.top <= 0 && head.top <= 109.5);
    });

    suite.test('量不到或季節不對就不接；沒有外框什麼都不做', () => {
        assert.isTrue(hallBleedState({ width: 0, height: 0 }, { width: 1, height: 1, y: 0 }, 1, false) === null);
        assert.isTrue(hallBleedState({ width: 1, height: 1 }, { width: 1, height: 1, y: 0 }, 9, false) === null);
        sendHallBleed(null);
    });

    suite.test('開賞、任務結算、彈窗蓋住大廳時收掉背景層', () => {
        assert.isTrue(['RewardScreen', 'MissionResultScreen', 'UiPopup:openingLetter'].every(coversHallBleed));
        assert.isTrue(!coversHallBleed('LobbyHallHost'));
    });

    suite.test('四季窄條都在、單季解開不超過 0.6MB；畫布尺寸計算沒改', () => {
        for (const season of ['spring', 'summer', 'autumn', 'winter']) {
            let bytes = 0;
            for (const part of ['top', 'bottom']) {
                const jpg = fs.readFileSync(path.join(__dirname, '..', 'build-templates/web-desktop/hall-bleed', `${season}-${part}.jpg`));
                const sof = jpg.indexOf(Buffer.from([0xff, 0xc0]));
                const at = sof >= 0 ? sof : jpg.indexOf(Buffer.from([0xff, 0xc2]));
                bytes += jpg.readUInt16BE(at + 5) * jpg.readUInt16BE(at + 7) * 4;
            }
            assert.isTrue(bytes > 0 && bytes <= 600000, `${season} ${bytes}`);
        }
        const size = shell.readWindowSize({ innerWidth: 390, innerHeight: 844 });
        assert.equals(844, size.height);
    });

    suite.test('直拿資源列五格依序都開、用整寬；日期讓出選單鈕', () => {
        const layout = JSON.parse(read('assets/resources/ui-spec/layouts/lobby-hall-screen.layout.portrait.json'));
        const find = (node: any, name: string): any => node.name === name ? node : (node.children ?? []).reduce((hit: any, c: any) => hit ?? find(c, name), undefined);
        const row = find(layout.root ?? layout, 'LobbyHallScreen_div_11');
        const chips = row.children.filter((c: any) => c.active !== false);
        assert.equals(5, chips.length);
        const width = chips.reduce((sum: number, c: any) => sum + c.width, 0) + row.layout.spacingX * (chips.length - 1);
        assert.equals(1040, width);
        assert.equals('div_12,silver_chip,div_13,div_14,div_15', chips.map((c: any) => c.name.replace('LobbyHallScreen_', '')).join(','));
        const plate = find(layout.root ?? layout, 'LobbyHallScreen_div_8');
        assert.isTrue(plate.widget.right >= 110, '日期右邊留給 ☰');
    });

    return suite;
}
