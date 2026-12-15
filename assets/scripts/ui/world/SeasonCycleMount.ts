/**
 * SeasonCycleMount — 把季序呼叫端接到大地圖：換季時自動演季末天下（PROG-2-12294）。
 *
 * - 地圖資料（城、路、開局歸屬、事件參數、演出參數）用 resources 非同步載入；載入完才掛 sink，
 *   載入前換季不演（不影響換季本身）。
 * - 季末事件由 SeasonShowCycle 逐季推進，同一季重複呼叫不重算；沒有事件的季不開演出。
 * - 「自動演出」開關關閉時照常推進世界，只是不開演出（SeasonAutoShowPref）。
 */
import { JsonAsset, resources } from 'cc';
import { normalizeGenParams } from '../../core/world/SeasonEventGenerator';
import { buildSeasonCycleWorld, seasonSeedOf, type WorldGeoLike } from '../../core/world/SeasonCycleWorld';
import { createSeasonCycle, createSeasonCycleSink, toShowScriptInput, type SeasonCycleStep } from '../../core/world/SeasonShowCycle';
import type { SeasonShowStageTuning } from '../../core/world/SeasonShowStage';
import { isSeasonAutoShowOn } from './SeasonAutoShowPref';
import type { WorldMapEntry } from './WorldMapEntry';
import { tr } from './anim/WorldMapI18n';

export interface SeasonSinkSession {
    setSeasonWorldSink(sink: ((ctx: { seasonIndex: number }) => void) | null): void;
    readonly clanUuid: string;
}

function loadJson(path: string): Promise<unknown> {
    return new Promise((resolve, reject) => {
        resources.load(path, JsonAsset, (err, asset) => {
            if (err || !asset) reject(err ?? new Error(path));
            else resolve(asset.json);
        });
    });
}

let mounted = false;

/** 只掛一次（同一個 session）。 */
export function mountSeasonAutoShow(session: SeasonSinkSession, entry: WorldMapEntry): void {
    if (mounted) return;
    mounted = true;
    Promise.all([
        loadJson('data/world-geo.v1'),
        loadJson('data/world-city-owner.v1'),
        loadJson('data/hall-map/hall-map-events'),
        loadJson('data/season-event-gen.provisional'),
        loadJson('data/season-show-tuning'),
    ]).then(([geo, owners, hall, genRaw, tuning]) => {
        const world = buildSeasonCycleWorld(
            geo as WorldGeoLike,
            (hall as { nationSeats?: Record<string, string> }).nationSeats ?? {},
            (owners as { overrides?: Record<string, string> }).overrides ?? {},
        );
        const cycle = createSeasonCycle({
            world, params: normalizeGenParams(genRaw), seed: seasonSeedOf(session.clanUuid), startSeason: 0,
        });
        session.setSeasonWorldSink(createSeasonCycleSink(cycle, (step) => showStep(entry, tuning as SeasonShowStageTuning, step)));
    }).catch(() => {
        mounted = false;
    });
}

function showStep(entry: WorldMapEntry, tuning: SeasonShowStageTuning, step: SeasonCycleStep): void {
    if (!isSeasonAutoShowOn() || step.graded.length === 0) return;
    entry.openSeasonShow(
        toShowScriptInput({ tuning, rumorRecords: [], revealed: [] }, step),
        { seasonLabel: tr('season_show.auto.label', '第{0}季').replace('{0}', String(step.seasonIndex + 1)), seasonIndex: step.seasonIndex },
    );
}
