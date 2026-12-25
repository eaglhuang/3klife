/**
 * LifeStreetCornerLayout1225.test.ts — 說話頁找人鈕不蓋選項；右下各鈕與需求條不重疊（直拿、橫拿）
 */
import { assert, TestSuite } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';
import { figureStoryScreen, storyPanelRect, type FigureStoryView } from '../assets/scripts/ui/coreux/FigureStoryLayout';
import { festivalEntryRect } from '../assets/scripts/ui/life/LifeFestivalPlay';
import { encounterBarRect, layoutMailEnvelope } from '../assets/scripts/ui/life/LifeMailEnvelopeLayout';
import { dockNeedPanel } from '../assets/scripts/ui/life/StreetPanelLayout';
import { layoutFindButton, rectsOverlap, unitOf } from '../assets/scripts/ui/life/LifeFindButtonLayout';

const SCREENS: ReadonlyArray<[number, number]> = [[390, 844], [1080, 2340], [844, 390], [1920, 1080]];

export function createLifeStreetCornerLayout1225Suite(): TestSuite {
    const suite = new TestSuite('LifeStreetCornerLayout1225（右下版面）');

    suite.test('說話頁找人鈕仍在、移到對話框上方，不蓋任何選項鈕', () => {
        const view: FigureStoryView = {
            bg: 'bg', shopName: '街', speakerId: 'a', line: '天氣不錯。', actions: ['閒聊', '送禮'], leaveLabel: '離開',
            people: [{ id: 'a', headId: 'a', name: '甲' }, { id: 'b', headId: 'b', name: '乙' }],
        };
        for (const [w, h] of SCREENS) {
            const { frame, items } = figureStoryScreen(w, h, view);
            const box = storyPanelRect(items, frame.scale, w, h)!;
            const find = layoutFindButton(w, h, [box]);
            assert.isTrue(find.fits && !rectsOverlap(find, box), `${w}x${h}`);
        }
    });

    suite.test('找人、信封、燈謎互不重疊（橫拿同一欄）；需求條不壓它們與事件列，也不出畫面', () => {
        for (const [w, h] of SCREENS) {
            const find = layoutFindButton(w, h, []);
            const bar = encounterBarRect(w, h, unitOf(w, h) * 390, h >= w);
            const mail = layoutMailEnvelope(w, h, find, [bar]);
            const entry = festivalEntryRect(w, h, find.y + find.h + 12, mail);
            if (w > h) assert.equals(Math.round(mail.x + mail.w), Math.round(entry.x + entry.w), `${w}x${h} 同一欄`);
            const column = [find, mail, entry];
            const all = [...column, bar];
            for (let i = 0; i < column.length; i++) for (let j = i + 1; j < column.length; j++) assert.isTrue(!rectsOverlap(column[i], column[j]), `${w}x${h} 欄內 ${i}-${j}`);
            const p = dockNeedPanel(w, h, { bottomReserve: Math.round(h * 0.16), maxW: Math.round(w * 0.9), obstacles: all })!;
            assert.isTrue(!!p, `${w}x${h} 需求條放得下`);
            const box = { x: p.x - p.layout.panelW / 2, y: p.y - p.layout.panelH / 2, w: p.layout.panelW, h: p.layout.panelH };
            assert.isTrue(all.every((r) => !rectsOverlap(box, r)), `${w}x${h} 需求條重疊`);
            assert.isTrue(box.x >= -w / 2 && box.x + box.w <= w / 2 && box.y + box.h <= h / 2, `${w}x${h} 出畫面`);
        }
    });

    suite.test('圓鈕開著時需求條與事件列收起', () => {
        const read = (f: string): string => fs.readFileSync(path.join(__dirname, '..', 'assets', 'scripts', 'ui', 'life', 'cocos', f), 'utf8');
        assert.isTrue(read('LifeProtoScene.ts').indexOf('setHidden(busy || !!this.radial?.isOpen)') > 0);
        assert.isTrue(read('LifeStreetSocialHost.ts').indexOf('if (this.o.menuOpen?.()) this.needPanel.node.active = false;') > 0);
    });

    return suite;
}
