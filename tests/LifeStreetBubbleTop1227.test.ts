/** 大街泡泡：不蓋別人的臉；上方擺不下換到腳下或縮小（直 390x844、橫 844x390） */
import { TestSuite, assert } from './TestRunner';
import { placeBubbleClear } from '../assets/scripts/ui/life/LifeBubblePlace';
import { placeBubble, rectsOverlap } from '../assets/scripts/ui/civilian/PasserbyTalkModel';

export function createLifeStreetBubbleTop1227Suite(): TestSuite {
    const suite = new TestSuite('LifeStreetBubbleTop1227（泡泡不蓋臉）');

    suite.test('直橫：頭上整片是別人的臉時，泡泡換到腳下且不蓋臉', () => {
        for (const [w, h] of [[390, 844], [844, 390]]) {
            const view = { l: -w / 2, r: w / 2, b: -h / 2, t: h / 2 };
            const faces = [{ x: -w / 2, y: 40, w, h: h / 2 - 40 }];
            const at = placeBubbleClear(0, 40, 160, 50, view, [], faces, -40)!;
            assert.isTrue(!!at && at.y + 50 * at.scale <= -40, `${w}x${h} 應在腳下`);

            const speaker = { x: -25, y: -10, w: 50, h: 50 };
            const above = { x: -w / 2, y: 45, w, h };
            const r = placeBubble(speaker, { w: 160, h: 50 }, { x: -w / 2, y: -h / 2, w, h }, [above])!;
            assert.isTrue(!!r && r.y + r.h <= speaker.y && !rectsOverlap(r, above), `${w}x${h} 路人泡泡換到腳下`);
        }
    });

    return suite;
}
