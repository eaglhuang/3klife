/**
 * HallMapWorldEventCue.test.ts — 季事件總線 → 大廳勢力圖推近提示（PROG-2-10481，provisional）
 */
import { assert, TestSuite } from './TestRunner';
import type { HallMapEventCatalog } from '../assets/scripts/core/systems/HallMapEventMapper';
import type { HallMapLayout } from '../assets/scripts/core/systems/HallMapFocusPlanner';
import { readProvinceCentroids } from '../assets/scripts/core/systems/HallMapFocusPlanner';
import { planHallMapCues } from '../assets/scripts/core/systems/HallMapWorldEventCue';
import type { WorldEvent } from '../assets/scripts/core/systems/RivalWorldEvents';

function loadJson<T>(rel: string): T {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const fs = require('fs') as typeof import('fs');
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const path = require('path') as typeof import('path');
    return JSON.parse(fs.readFileSync(path.join(__dirname, '..', rel), 'utf8')) as T;
}

const LAYOUT = loadJson<HallMapLayout>('assets/resources/data/hall-map/hall-map-layout.json');
const CATALOG = loadJson<HallMapEventCatalog>('assets/resources/data/hall-map/hall-map-events.json');
const CENTROIDS = readProvinceCentroids(loadJson<{ provinces: { id: string; centroid?: number[] }[] }>('assets/resources/data/hall-map/han13-provinces.json').provinces);

function ev(partial: Partial<WorldEvent> & Pick<WorldEvent, 'kind' | 'nationId'>): WorldEvent {
    return {
        seq: 1,
        season: 1,
        group: partial.kind === 'alliance' || partial.kind === 'war' ? 'diplomacy' : 'military',
        source: 'player',
        message: `${partial.kind}-${partial.nationId}`,
        ...partial,
    };
}

export function createHallMapWorldEventCueSuite(): TestSuite {
    const suite = new TestSuite('HallMapWorldEventCue');

    suite.test('每筆外交／軍事事件推近到相關勢力根據地，一筆一站且保留 kind／group', () => {
        const cues = planHallMapCues([
            ev({ kind: 'alliance', nationId: 'wei' }),
            ev({ kind: 'campaign', nationId: 'shu' }),
        ], CATALOG, CENTROIDS, LAYOUT);
        assert.equals(2, cues.length);
        assert.equals('alliance', cues[0].kind);
        assert.equals('diplomacy', cues[0].group);
        assert.equals('focus', cues[0].step.mode);
        assert.equals(CATALOG.nationSeats.wei, cues[0].step.event?.provinceId ?? '');
        assert.equals(CATALOG.nationSeats.shu, cues[1].step.event?.provinceId ?? '');
    });

    suite.test('季結算的 AI 來犯（ai + attack）略過，避免與換季聚焦重複播', () => {
        const cues = planHallMapCues([
            ev({ kind: 'attack', nationId: 'wei', source: 'ai', group: 'military' }),
            ev({ kind: 'victory', nationId: 'wei', source: 'ai', group: 'military' }),
        ], CATALOG, CENTROIDS, LAYOUT);
        assert.equals(1, cues.length);
        assert.equals('victory', cues[0].kind);
    });

    suite.test('查不到根據地的勢力略過，不丟錯', () => {
        const cues = planHallMapCues([ev({ kind: 'war', nationId: 'nobody' })], CATALOG, CENTROIDS, LAYOUT);
        assert.equals(0, cues.length);
    });

    suite.test('標籤直接用事件訊息，字章來自 eventKinds 或預設表', () => {
        const cues = planHallMapCues([ev({ kind: 'occupy', nationId: 'wei', source: 'player', message: '奪下 魏 一塊領地', group: 'military' })], CATALOG, CENTROIDS, LAYOUT);
        assert.equals('奪下 魏 一塊領地', cues[0].step.event?.label ?? '');
        assert.isTrue((cues[0].step.event?.glyph ?? '').length > 0);
    });

    return suite;
}
