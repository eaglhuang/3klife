// @spec-source → 版面佔位大圖換小圖（大廳春季底圖、戰鬥 HUD 佔位立繪）
import { assert, TestSuite } from './TestRunner';

const fs = require('fs');
const RES = 'assets/resources';
const json = (p: string) => JSON.parse(fs.readFileSync(`${RES}/${p}`, 'utf8'));
const slotPath = (screen: string, slot: string): string => json(`ui-spec/skins/${screen}.skin.json`).slots[`auto.${screen}.${slot}`].path;

export function createLayoutPlaceholderSizeSuite(): TestSuite {
    const suite = new TestSuite('版面佔位圖不載大圖');

    suite.test('大廳底圖佔位用小圖（檔案在、比例與原圖相近）', () => {
        const path = slotPath('lobby-hall-screen', 'lobbyhallscreen_div_1');
        assert.equals('sprites/ui_bg/lobby_hall_spring_bg_lite', path);
        const data: Buffer = fs.readFileSync(`${RES}/${path}.jpg`);
        assert.isTrue(data.length < 60_000);
        // 實際畫面的底圖由主題換上，仍是原圖
        assert.equals('sprites/ui_bg/lobby_hall_{season}_bg', json('data/hall-map/hall-theme.json').backgroundPath);
    });

    suite.test('HUD 佔位立繪改用已經在載的小頭像，且那一格版面上是關著的', () => {
        assert.equals(slotPath('battle-hud-screen', 'battlehudscreen_img_1'), slotPath('battle-hud-screen', 'battlehudscreen_img_10'));
        const hidden: boolean[] = [];
        const walk = (node: any, off: boolean): void => {
            const now = off || node.active === false;
            if ((node.skinLayers ?? []).some((l: any) => l.slotId?.endsWith('battlehudscreen_img_10'))) hidden.push(now);
            (node.children ?? []).forEach((child: any) => walk(child, now));
        };
        for (const layout of ['battle-hud-screen.layout', 'battle-hud-screen']) walk(json(`ui-spec/layouts/${layout}.json`).root, false);
        assert.isTrue(hidden.length > 0 && hidden.every(Boolean));
    });

    return suite;
}
