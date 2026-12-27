/**
 * LobbyLightSkin.test.ts — 大廳「淡雅白」：資訊板／氣泡半透明、連座與分隔線、史小境那句話的拆法（PROG-2-12785）。
 */
import { isBoardKind, materialBoardSkin, plateRowLayout } from '../assets/scripts/ui/core/MaterialPlateLogic';
import { drawMaterialBoard } from '../assets/scripts/ui/components/MaterialPlate';
import { speechLines, splitSpeaker } from '../assets/scripts/ui/kit/UiSpeech';
import { Graphics } from 'cc';
import { assert, TestSuite } from './TestRunner';

export function createLobbyLightSkinSuite(): TestSuite {
    const suite = new TestSuite('大廳淡雅白');

    suite.test('材質：資訊板與氣泡半透明有細線，氣泡約 83%；座上的按鈕只有按下才有底色', () => {
        for (const material of ['porcelain', 'titan']) {
            const info = materialBoardSkin(material, 'info', 'normal');
            const bubble = materialBoardSkin(material, 'bubble', 'normal');
            assert.isTrue(!!info.fill && info.fill[3] < 230 && !!info.line, material);
            assert.equals(83, Math.round((bubble.fill?.[3] ?? 0) / 2.55));
            assert.equals(null, materialBoardSkin(material, 'bare', 'normal').fill);
            assert.isTrue(!!materialBoardSkin(material, 'bare', 'pressed').fill);
        }
        assert.isTrue(isBoardKind('info') && !isBoardKind('main') && !isBoardKind('plate'));
    });

    suite.test('氣泡一筆畫完：尖角在左、夾在圓角之間，只填一次才不會疊深', () => {
        const g = new Graphics();
        const points: Array<[number, number]> = [];
        let fills = 0;
        Object.assign(g, {
            clear: () => undefined, stroke: () => undefined, close: () => undefined, moveTo: () => undefined, quadraticCurveTo: () => undefined,
            lineTo: (x: number, y: number) => { points.push([x, y]); }, fill: () => { fills++; },
        });
        drawMaterialBoard(g, { kind: 'bubble', material: 'porcelain', state: 'normal', width: 400, height: 120, cssScale: 1, tail: { y: 999, size: 9 } });
        const tip = points.filter(([x]) => x < -200);
        assert.equals(1, tip.length);
        assert.isTrue(tip[0][0] === -209 && tip[0][1] <= 60 - 12);
        assert.equals(1, fills);
    });

    suite.test('連座：包住所有顯示的項目；主鈕旁邊不畫分隔線，其餘每兩個之間一條', () => {
        const items = [0, 1, 2, 3, 4].map((i) => ({ x: (i - 2) * 208, y: 0, w: 198, h: 116, solid: i === 0 }));
        const seat = plateRowLayout([...items].reverse(), 10, 6);
        assert.equals('1050,128', `${seat?.w},${seat?.h}`);
        assert.equals('-104,104,312', seat?.dividers.join());
        const shifted = plateRowLayout(items.slice(1, 3), 0, 0);
        assert.equals('-104|0', `${shifted?.x}|${shifted?.dividers.join()}`);
        assert.equals(null, plateRowLayout([], 0, 0));
    });

    suite.test('史小境那句：四語都拆得出名字；沒有冒號就整句當內容；行數有上限', () => {
        assert.equals('史小境|別看了，點「出征」！', Object.values(splitSpeaker('史小境：別看了，點「出征」！')).join('|'));
        assert.equals('Shi Xiaojing|Stop browsing: go!', Object.values(splitSpeaker('Shi Xiaojing: Stop browsing: go!')).join('|'));
        assert.equals('|沒有名字', Object.values(splitSpeaker('沒有名字')).join('|'));
        assert.equals('1,2,4', [speechLines('短句', 14), speechLines('別看了，點「出征」！對面已經在門口喊你名字了。', 14), speechLines('字'.repeat(200), 14)].join());
    });

    return suite;
}
