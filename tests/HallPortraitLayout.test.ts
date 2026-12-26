import { TestSuite, assert } from './TestRunner';
import { HALL_PORTRAIT_TAG_FONT, hallActorSize, hallPortraitPlacement, hallPortraitWander } from '../assets/scripts/core/systems/HallPortraitLayout';

const fs = require('fs') as typeof import('fs');
const path = require('path') as typeof import('path');
const json = (p: string): any => JSON.parse(fs.readFileSync(path.join(__dirname, '../assets/resources/data/hall-map', p), 'utf8'));

/** 直拿兩支手機的可見畫布（寬固定 1080） */
const PHONES = [[390, 844], [375, 812]].map(([w, h]) => ({ name: `${w}x${h}`, w: 1080, h: Math.round(1080 * h / w) }));
/** 推進一季／出去逛逛那排的上緣（離畫面底） */
const ACTION_ROW_TOP = 166 + 120;
/** 寬／高：趙雲 236×512、張飛 279×467 */
const ART = [{ w: 236, h: 512 }, { w: 279, h: 467 }];

export function createHallPortraitLayoutSuite(): TestSuite {
    const suite = new TestSuite('HallPortraitLayout');
    const spots = json('hall-stage-spots.json');
    const drop = json('hall-theme.json').portrait?.artFit?.crowdDropRatio ?? 0.05;
    const placed = (id: string): { stageX: number; stageY: number; height: number } => {
        const s = spots.spots.find((x: any) => x.id === id);
        return hallPortraitPlacement({ stageX: s.footX - 960, stageY: 540 - s.footY, height: s.height });
    };

    suite.test('放大 1.4 倍：圖高、寬上限、名字', () => {
        const before = hallActorSize(279, 467, 216, false);
        const after = hallActorSize(279, 467, 216 * 1.4, true);
        assert.isTrue(Math.abs(after.height / before.height - 1.4) < 0.001 && Math.abs(after.width / before.width - 1.4) < 0.001);
        assert.isTrue(HALL_PORTRAIT_TAG_FONT >= 34 * 1.4);
    });

    suite.test('前三個站位的小人兩兩不重疊、不出畫面', () => {
        const actors = spots.fillOrder.slice(0, 3).map((id: string) => placed(id));
        for (const a of ART) for (const b of ART) for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) {
            const wa = hallActorSize(a.w, a.h, actors[i].height, true).width;
            const wb = hallActorSize(b.w, b.h, actors[j].height, true).width;
            assert.isTrue(Math.abs(actors[i].stageX - actors[j].stageX) >= (wa + wb) / 2, `spot ${i}/${j}`);
        }
        for (const s of spots.spots) assert.isTrue(Math.abs(placed(s.id).stageX) + 98 <= 540, s.id);
    });

    suite.test('走動：目標拉開到最寬小人之上、走到最邊與最低都不出畫面、不蓋推進一季那排', () => {
        const data = hallPortraitWander(json('hall-wander.json'));
        assert.isTrue(data.minDistance * 0.72 >= 181);
        assert.isTrue(data.floor.x0 - 960 - 98 >= -540 && data.floor.x1 - 960 + 98 <= 540);
        for (const p of data.floorPolygon ?? []) assert.isTrue(Math.abs(p.x - 960) + 98 <= 540);
        const lowestFoot = 540 - data.floor.y1;
        for (const phone of PHONES) {
            const tagBottom = lowestFoot - phone.h * drop - 20 - (HALL_PORTRAIT_TAG_FONT + 6) / 2 - 3 * (HALL_PORTRAIT_TAG_FONT + 6);
            assert.isTrue(tagBottom > -phone.h / 2 + ACTION_ROW_TOP, phone.name);
        }
    });

    suite.test('元件接線：直拿用放大站位與走動，橫拿原樣', () => {
        const read = (p: string): string => fs.readFileSync(path.join(__dirname, '../assets/scripts', p), 'utf8');
        const crowd = read('ui/components/HallStageCrowd.ts');
        assert.isTrue(crowd.includes('const placement = portrait ? hallPortraitPlacement(raw) : raw;'));
        assert.isTrue(crowd.includes('hallActorSize(origW, origH, placement.height, portrait)'));
        assert.isTrue(read('ui/core/LobbyHallScreenBinder.ts').includes('hallPortraitWander(data)'));
    });

    return suite;
}
