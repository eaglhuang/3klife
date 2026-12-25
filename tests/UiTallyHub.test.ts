/**
 * UiTallyHub.test.ts — 共用虎符卡與可下滑據點的排版、按下判定、載圖範圍（PROG-2-12785）。
 */
import {
    hubAnchorOf, hubArtPlan, hubCurrent, hubHitBox, hubJump, hubLength, hubLock, hubOverlaps, hubRestore, hubSlots,
} from '../assets/scripts/ui/kit/UiHubLogic';
import type { HubEntrance, HubSection } from '../assets/scripts/ui/kit/UiHubTypes';
import type { UiText } from '../assets/scripts/ui/kit/UiKitTypes';
import {
    coverCrop, tallyArtShade, tallyCardDraggable, tallyCardLayout, tallyCardRatio, tallyCardTap, tallyFilterBar, tallyFrameScale, tallyFrameSources, tallyGrid, tallyStars,
} from '../assets/scripts/ui/kit/UiTallyLogic';
import type { TallyCardSize, TallyCardView } from '../assets/scripts/ui/kit/UiTallyTypes';
import { assert, TestSuite } from './TestRunner';

const text = (literal: string): UiText => ({ literal });
const card = (extra: Partial<TallyCardView> = {}): TallyCardView => ({
    id: 'c1', name: text('虎豹騎'), troopType: 'cavalry', rarity: 'SSR', stars: 3, ownership: { kind: 'owned', count: 1 }, ...extra,
});
const entrance = (id: string, x: number, y: number, extra: Partial<HubEntrance> = {}): HubEntrance => {
    const rect = { x, y, width: 0.05, height: 0.05 };
    return { id: `hub.${id}`, title: text(id), hit: { portrait: rect, landscape: rect }, ...extra };
};
const section = (id: string, extra: Partial<HubSection> = {}): HubSection => ({
    id, title: text(id), art: { portrait: { id: `${id}.p`, aspect: 0.75 }, landscape: { id: `${id}.l`, aspect: 812 / 300 } },
    entrances: [entrance(id, 0.4, 0.4)], ...extra,
});

export function createUiTallyHubSuite(): TestSuite {
    const suite = new TestSuite('共用虎符卡與可下滑據點');

    suite.test('虎符卡：未擁有、鎖定、不能用各帶原因；長按都能看；只有能用的才拖得動', () => {
        const states: TallyCardView[] = [
            card(),
            card({ ownership: { kind: 'unowned', howTo: text('招募') }, state: { kind: 'locked', reason: text('三級') } }),
            card({ state: { kind: 'locked', reason: text('三級') } }),
            card({ state: { kind: 'unavailable', short: text('缺兵'), reason: text('還差 200 兵') } }),
        ];
        const seen = states.map((view) => { const e = tallyCardTap(view); return e.type === 'blocked' ? `${e.why}:${'literal' in e.reason ? e.reason.literal : ''}` : e.type; });
        assert.equals('press|unowned:招募|locked:三級|unavailable:還差 200 兵', seen.join('|'));
        assert.isTrue(states.every((view) => tallyCardTap(view, true).type === 'longPress'));
        assert.equals('true,false,false,false', states.map(tallyCardDraggable).join());
        assert.equals('1,0,0.45,0.45', states.map(tallyArtShade).join());
    });

    suite.test('虎符卡：星數依稀有度封頂；四種尺寸該有的欄位都在卡內', () => {
        assert.equals('3,5,1', [tallyStars('R', 9), tallyStars('UR', 9), tallyStars('SR', 0)].join());
        const has = (size: TallyCardSize): string => Object.keys(tallyCardLayout(size, 300, 1)).sort().join();
        assert.equals('badge,flag,matchup,name,rarity,stars', has('slot'));
        assert.isFalse(/owner|stars|count/.test(has('hand')));
        assert.isTrue(/owner/.test(has('large')) && /reason/.test(has('large')) && !/reason/.test(has('cell')));
        for (const [size, width] of [['hand', 150], ['cell', 168], ['large', 343], ['slot', 80]] as const) {
            const height = width * tallyCardRatio(size);
            for (const [part, box] of Object.entries(tallyCardLayout(size, width, 1))) {
                if (part === 'badge') continue;
                assert.isTrue(Math.abs(box.x) + box.w / 2 <= width / 2 && Math.abs(box.y) + box.h / 2 <= height / 2 + 0.01, `${size} ${part}`);
            }
        }
    });

    suite.test('虎符卡列表：375 寬排 cell 兩張、large 一張、slot 四張；有原因時加高一列', () => {
        const width = 343;
        assert.equals('2,1,4', (['cell', 'large', 'slot'] as const).map((size) => tallyGrid(size, width, 1, false).columns).join());
        assert.equals(20, Math.round(tallyGrid('cell', width, 1, true).rowHeight - tallyGrid('cell', width, 1, false).rowHeight));
        const slot = tallyGrid('slot', width, 1, false);
        assert.isTrue(slot.cardWidth >= 78 && slot.cardWidth * 4 + slot.gap * 3 <= width + 0.01);
    });

    suite.test('外框：只有窄版先找直式框，沒圖退橫式再退染色框；兩種框角飾大小一致', () => {
        const tried = (size: TallyCardSize, frame: string | null, framePortrait?: string | null): string =>
            tallyFrameSources(size, { frame, framePortrait }, 'dye').map((s) => `${s.path}${s.tinted ? '*' : ''}`).join();
        assert.equals('v,h,dye*', tried('slot', 'h', 'v'));
        assert.equals('h,dye*|dye*|dye*', [tried('cell', 'h', 'v'), tried('slot', null, null), tried('slot', null)].join('|'));
        assert.equals('1,1', [tallyFrameScale(287, 402, true), tallyFrameScale(287, 142, false)].join());
    });

    suite.test('篩選列：只有一顆籤時置中，有說明就靠左並把右邊填滿；放不下時靠左可滑', () => {
        assert.equals('{"start":131.5,"note":null}', JSON.stringify(tallyFilterBar(343, 80, 96, false, 12)));
        const { start, note } = tallyFilterBar(343, 80, 96, true, 12);
        assert.isTrue(start === 0 && !!note && note.x - note.w / 2 >= 80 - 343 / 2 && note.x + note.w / 2 <= 343 / 2);
        assert.equals('{"start":0,"note":null}', JSON.stringify(tallyFilterBar(343, 500, 96, true, 12)));
        assert.equals(null, tallyFilterBar(343, 260, 96, true, 12).note);
    });

    suite.test('卡圖等比填滿：橫圖放進直框只裁左右', () => {
        const crop = coverCrop({ w: 287, h: 142 }, { w: 80, h: 112 });
        assert.isTrue(crop.horizontal && Math.round(crop.h) === 112 && Math.abs(crop.w * crop.range - 80) < 0.01);
        assert.equals(1, coverCrop({ w: 0, h: 0 }, { w: 80, h: 112 }).range);
    });

    suite.test('據點：段高依圖比例；中線決定目前段；最多留五張', () => {
        const slots = hubSlots(['a', 'b', 'c', 'd', 'e', 'f'].map((id) => section(id)), 375, 'portrait');
        assert.equals('500,3000', `${slots[1].top},${hubLength(slots)}`);
        assert.equals('0,1,5', [hubCurrent(slots, 0, 812), hubCurrent(slots, 200, 812), hubCurrent(slots, 9999, 812)].join());
        assert.equals('{"load":[0,1],"drop":[]}', JSON.stringify(hubArtPlan(0, 6, new Set())));
        assert.equals('{"load":[4],"drop":[0]}', JSON.stringify(hubArtPlan(3, 6, new Set([0, 1, 2, 3]))));
        let held = new Set<number>();
        for (const at of [0, 1, 2, 3, 4, 5, 4, 3, 2]) {
            const plan = hubArtPlan(at, 6, held);
            held = new Set([...held].filter((i) => !plan.drop.includes(i)).concat(plan.load));
            assert.isTrue(held.size <= 5, `${at}: ${held.size}`);
        }
    });

    suite.test('據點：更新資料、轉向後停在同一段；段被拿掉停到最近的', () => {
        const all = ['a', 'b', 'c'].map((id) => section(id));
        const old = hubSlots(all, 375, 'portrait');
        const anchor = hubAnchorOf(old, 500, 400);
        assert.equals('b', anchor?.section);
        if (!anchor) return;
        const ids = ['a', 'b', 'c'];
        assert.equals(500, Math.round(hubRestore(old, 400, anchor, ids)));
        const wide = hubSlots(all, 812, 'landscape');
        assert.equals(1, hubCurrent(wide, hubRestore(wide, 375, anchor, ids), 375));
        const fewer = hubSlots([all[0], all[2]], 375, 'portrait');
        assert.equals(1, hubCurrent(fewer, hubRestore(fewer, 400, anchor, ids), 400));
        assert.equals('453,1100', [hubJump(old, 1, 400, 47), hubJump(old, 2, 400, 47, 0.9)].join());
    });

    suite.test('據點：小入口補到 44 並留在段內；重疊會列出；整段鎖優先', () => {
        const box = hubHitBox({ x: 0.98, y: 0, width: 0.02, height: 0.02 }, 375, 500, 44);
        assert.isTrue(box.w === 44 && box.h === 44 && box.x + 22 <= 187.5 && box.y + 22 <= 250);
        const crowded = section('a', { entrances: [entrance('x', 0.4, 0.4), entrance('y', 0.45, 0.4), entrance('z', 0.8, 0.8)] });
        assert.equals('hub.x×hub.y', hubOverlaps(crowded, 'portrait', 375, 44).join());
        const gate = { kind: 'locked', condition: text('主城三級') } as const;
        const door = entrance('x', 0.4, 0.4, { gate: { kind: 'locked', condition: text('入口') } });
        assert.equals('主城三級', JSON.stringify(hubLock(section('a', { gate }), door)?.condition).slice(12, -2));
        assert.equals(null, hubLock(section('a'), entrance('x', 0, 0)));
    });

    return suite;
}
