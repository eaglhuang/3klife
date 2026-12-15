/**
 * SeasonCycleMount — 把季序呼叫端接到大地圖：換季時自動演季末天下（PROG-2-12294）。
 *
 * - 地圖資料（城、路、開局歸屬、事件參數、演出參數、可信度與傳聞參數）用 resources 非同步載入；載入完才掛 sink，
 *   載入前換季不演（不影響換季本身）。
 * - 季末事件由 SeasonShowCycle 逐季推進，同一季重複呼叫不重算；沒有事件的季不開演出。
 * - 傳聞（PROG-2-12297）：每季事件先過可信度，低可信度 C 級留傳聞紀錄，到期揭曉進演出。
 *   耳目目前只有玩家根據地州內的城（ownCity），其餘耳目來源待接。
 * - 季名取既有「春季／夏季／秋季／冬季」字串。
 * - 「自動演出」開關關閉時照常推進世界與傳聞，只是不開演出（SeasonAutoShowPref）。
 */
import { JsonAsset, resources } from 'cc';
import { normalizeGenParams } from '../../core/world/SeasonEventGenerator';
import { buildSeasonCycleWorld, seasonSeedOf, swornNationIdsOf, type SwornPactLike, type WorldGeoLike } from '../../core/world/SeasonCycleWorld';
import { createSeasonCycle, createSeasonCycleSink, toShowScriptInput, type SeasonCycleStep } from '../../core/world/SeasonShowCycle';
import type { SeasonShowStageTuning } from '../../core/world/SeasonShowStage';
import { createWorldGeo } from '../../core/world/WorldGeo';
import { deriveEarsPlanB, hopsFromWorldGeo, parseCredibilityParams, type CredibilityParams, type HopsFinder } from '../../core/world/SeasonShowCredibility';
import { parseRumorParams, type RumorParams } from '../../core/world/SeasonShowRumor';
import { EMPTY_RUMOR_FEED, feedRumorSeason, type RumorFeedState } from '../../core/world/SeasonRumorFeed';
import type { RumorRecord } from '../../core/world/SeasonShowTypes';
import type { RevealedRumor } from '../../core/world/SeasonShowHeadlines';
import { isSeasonAutoShowOn } from './SeasonAutoShowPref';
import type { WorldMapEntry } from './WorldMapEntry';
import { tr } from './anim/WorldMapI18n';

export interface SeasonSinkSession {
    setSeasonWorldSink(sink: ((ctx: { seasonIndex: number }) => void) | null): void;
    readonly clanUuid: string;
    /** 玩家根據地州 id（GameSession.playerHallMapSeat） */
    readonly playerHallMapSeat: string;
    /** 結義狀態（GameSession.swornState）：結義耳目依此推導 */
    swornState(): { readonly pacts: readonly SwornPactLike[] };
}

const SEASON_NAMES = ['春季', '夏季', '秋季', '冬季'];

/** 季序（0 起算，0＝春）→ 季名；沿用既有的季名字串 */
export function seasonNameOf(seasonIndex: number): string {
    const i = ((seasonIndex % 4) + 4) % 4;
    return tr(`ui.academy.event.season_name.${i}`, SEASON_NAMES[i]);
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
        loadJson('data/season-show-grading'),
        loadJson('data/generals'),
    ]).then(([geo, owners, hall, genRaw, tuning, grading, generals]) => {
        const world = buildSeasonCycleWorld(
            geo as WorldGeoLike,
            (hall as { nationSeats?: Record<string, string> }).nationSeats ?? {},
            (owners as { overrides?: Record<string, string> }).overrides ?? {},
        );
        const cycle = createSeasonCycle({
            world, params: normalizeGenParams(genRaw), seed: seasonSeedOf(session.clanUuid), startSeason: 0,
        });
        const credibility: CredibilityParams = parseCredibilityParams(grading);
        const rumor: RumorParams = parseRumorParams(grading);
        const worldGeo = createWorldGeo(geo);
        const hops: HopsFinder = hopsFromWorldGeo(worldGeo);
        const seat = session.playerHallMapSeat;
        const homeCityIds = world.cities.filter((c) => c.province === seat).map((c) => c.id);
        const factionOf: Record<string, string> = {};
        const generalList: { id: string; faction?: string }[] = (generals as { id: string; faction?: string }[] | null) ?? [];
        for (const g of generalList) {
            if (g.faction) factionOf[g.id] = g.faction;
        }
        const swapPool = Array.from(new Set(Object.values(world.startOwners))).sort();
        let rumorState: RumorFeedState = EMPTY_RUMOR_FEED;
        session.setSeasonWorldSink(createSeasonCycleSink(cycle, (step) => {
            // 耳目每季重新推導：結義會隨玩家行動變動
            const ears = deriveEarsPlanB({
                playerCityId: homeCityIds[0],
                ownedCityIds: homeCityIds,
                swornNationIds: swornNationIdsOf(session.swornState().pacts, factionOf),
                seatCityOf: (nation) => worldGeo.seatCityOf(nation),
            }, credibility);
            const feed = feedRumorSeason({
                saveId: session.clanUuid, seasonIndex: step.seasonIndex, graded: step.graded,
                ears, hops, credibility, rumor, swapPool, state: rumorState,
            });
            rumorState = feed.state;
            showStep(entry, tuning as SeasonShowStageTuning, step, feed.rumorRecords, feed.revealed);
        }));
    }).catch(() => {
        mounted = false;
    });
}

function showStep(
    entry: WorldMapEntry,
    tuning: SeasonShowStageTuning,
    step: SeasonCycleStep,
    rumorRecords: RumorRecord[],
    revealed: RevealedRumor[],
): void {
    if (!isSeasonAutoShowOn() || (step.graded.length === 0 && revealed.length === 0)) return;
    entry.openSeasonShow(
        toShowScriptInput({ tuning, rumorRecords, revealed }, step),
        { seasonLabel: seasonNameOf(step.seasonIndex), seasonIndex: step.seasonIndex },
    );
}
