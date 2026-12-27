import { TestSuite, assert } from './TestRunner';
import { HALL_ACTOR_BOOST, HALL_PORTRAIT_TAG_FONT, hallActorSize, hallBubbleStyle, hallLandscapePlacement, hallLandscapeWander, hallPortraitPlacement, hallPortraitWander } from '../assets/scripts/core/systems/HallPortraitLayout';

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
        return hallPortraitPlacement({ spotId: id, stageX: s.footX - 960, stageY: 540 - s.footY, height: s.height });
    };

    suite.test('直拿 1.4×1.35、橫拿 1.35：圖高與寬上限同比例', () => {
        const base = { w: 279 * 216 / 467, h: 216 };
        for (const portrait of [true, false]) {
            const k = portrait ? 1.4 * 1.35 : 1.35;
            const after = hallActorSize(279, 467, 216 * k, portrait);
            assert.isTrue(Math.abs(after.height / base.h - k) < 0.001 && Math.abs(after.width / base.w - k) < 0.001);
        }
        assert.equals(HALL_ACTOR_BOOST, 1.35);
    });

    suite.test('直拿小人約佔螢幕高 15～18%（寬 1080 的畫布換算成手機畫面）', () => {
        for (const [w, h] of [[390, 844], [430, 932]]) for (const s of spots.spots) {
            const ratio = placed(s.id).height * (w / 1080) / h;
            assert.isTrue(ratio >= 0.15 && ratio <= 0.18, `${w}x${h} ${s.id} ${ratio}`);
        }
    });

    suite.test('預設 4 人：前四個進場點位相距至少 260、左右對稱、全部站位不出畫面', () => {
        const four = spots.fillOrder.slice(0, 4).map((id: string) => placed(id));
        for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) assert.isTrue(Math.abs(four[i].stageX - four[j].stageX) >= 260, `spot ${i}/${j}`);
        assert.equals(four.reduce((sum: number, p: { stageX: number }) => sum + p.stageX, 0), 0);
        for (const s of spots.spots) assert.isTrue(Math.abs(placed(s.id).stageX) + 140 * 1.4 * 1.35 / 2 <= 540, s.id);
    });

    suite.test('橫拿前三個站位不重疊、走動放大', () => {
        const at = (id: string): { stageX: number; height: number } => {
            const s = spots.spots.find((x: any) => x.id === id);
            return hallLandscapePlacement({ stageX: s.footX - 960, height: s.height });
        };
        const three = spots.fillOrder.slice(0, 3).map((id: string) => at(id));
        for (const a of ART) for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) {
            const wa = hallActorSize(a.w, a.h, three[i].height, false).width;
            const wb = hallActorSize(a.w, a.h, three[j].height, false).width;
            assert.isTrue(Math.abs(three[i].stageX - three[j].stageX) >= (wa + wb) / 2, `spot ${i}/${j}`);
        }
        const base = json('hall-wander.json');
        const data = hallLandscapeWander(base);
        assert.isTrue(Math.abs(data.generalScale - base.generalScale * 1.35) < 1e-9 && data.minDistance === base.minDistance);
    });

    suite.test('對話泡泡：大廳小人名牌放大，其他錨點不變', () => {
        assert.equals(hallBubbleStyle('tag-zhao-yun').fontSize, 32);
        assert.equals(hallBubbleStyle('tag-zhao-yun').maxWidth, 567);
        assert.equals(hallBubbleStyle('AvatarHead').fontSize, 24);
        assert.equals(hallBubbleStyle(undefined).maxWidth, 420);
    });

    suite.test('走動：目標拉開到最寬小人之上、走到最邊與最低都不出畫面、不蓋推進一季那排', () => {
        const data = hallPortraitWander(json('hall-wander.json'));
        assert.isTrue(data.minDistance === 260);
        assert.isTrue(data.floor.x0 - 960 - 133 >= -540 && data.floor.x1 - 960 + 133 <= 540);
        for (const p of data.floorPolygon ?? []) assert.isTrue(Math.abs(p.x - 960) + 133 <= 540);
        const lowestFoot = 540 - data.floor.y1;
        for (const phone of PHONES) {
            const tagBottom = lowestFoot - phone.h * drop - 20 - (HALL_PORTRAIT_TAG_FONT + 6) / 2 - 3 * (HALL_PORTRAIT_TAG_FONT + 6);
            assert.isTrue(tagBottom > -phone.h / 2 + ACTION_ROW_TOP, phone.name);
        }
    });

    suite.test('元件接線：直拿用放大站位與走動，橫拿同比例放大', () => {
        const read = (p: string): string => fs.readFileSync(path.join(__dirname, '../assets/scripts', p), 'utf8');
        const crowd = read('ui/components/HallStageCrowd.ts');
        assert.isTrue(crowd.includes('const placement = portrait ? hallPortraitPlacement(raw) : hallLandscapePlacement(raw);'));
        assert.isTrue(crowd.includes('hallActorSize(origW, origH, placement.height, portrait)'));
        assert.isTrue(read('ui/core/LobbyHallScreenBinder.ts').includes('hallPortraitWander(data) : hallLandscapeWander(data)'));
    });

    return suite;
}
