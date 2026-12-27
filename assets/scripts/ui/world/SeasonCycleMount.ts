/**
 * SeasonCycleMount — 把季序呼叫端接到大地圖：換季時自動演季末天下（PROG-2-12294）。
 *
 * - 地圖資料（城、路、開局歸屬、事件參數、演出參數、可信度與傳聞參數）用 resources 非同步載入；載入完才掛 sink，
 *   載入前換季不演（不影響換季本身）。
 * - 季末事件由 SeasonShowCycle 逐季推進，同一季重複呼叫不重算；沒有事件的季不開演出。
 * - 傳聞（PROG-2-12297）：每季事件先過可信度，低可信度 C 級留傳聞紀錄，到期揭曉進演出。
 *   耳目目前只有玩家根據地州內的城（ownCity），其餘耳目來源待接。
 * - 季名取既有「春季／夏季／秋季／冬季」字串。
 * - 城池歸屬（PROG-2-12627）：由存檔的玩家 id 與已過季數重算，不存檔。掛上時、重進大廳時、沒播演出的季都同步給地圖；
 *   播演出的季只先同步到上一季，這一季的換主留給演出逐城播。
 * - 資訊卡「近三季大事」（PROG-2-12646）：重開時由季事件重算近三季（S／A／B 級，傳聞不收）；播演出的季演完才併入，
 *   沒播的季立即併入。大勢外交（交易／送禮／會盟）只在 worldDiplomacy 旗標開時收，且只能取目前事件總線裡還在的，重開後可能缺。
 *   restoreOwners 關時，重開、重進大廳與沒播演出的季都不列易主／叛變（地圖沒換色）。
 * - 「自動演出」開關關閉時照常推進世界與傳聞，只是不開演出（SeasonAutoShowPref）。
 */
import { JsonAsset, resources } from 'cc';
import { normalizeGenParams } from '../../core/world/SeasonEventGenerator';
import { buildSeasonCycleWorld, seasonSeedOf, swornNationIdsOf, type SwornPactLike, type WorldGeoLike } from '../../core/world/SeasonCycleWorld';
import { normalizeRaidParams } from '../../core/world/FrontierRaidEvents';
import { changedOwners, createSeasonCycle, createSeasonCycleSink, SEASON_RANDOM_EVENTS_SHOW, toShowScriptInput, type SeasonCycleStep } from '../../core/world/SeasonShowCycle';
import type { SeasonShowStageTuning } from '../../core/world/SeasonShowStage';
import { createWorldGeo } from '../../core/world/WorldGeo';
import { deriveEarsPlanB, hopsFromWorldGeo, parseCredibilityParams, type CredibilityParams, type HopsFinder } from '../../core/world/SeasonShowCredibility';
import { parseRumorParams, type RumorParams } from '../../core/world/SeasonShowRumor';
import { EMPTY_RUMOR_FEED, feedRumorSeason, type RumorFeedState } from '../../core/world/SeasonRumorFeed';
import type { RumorRecord } from '../../core/world/SeasonShowTypes';
import type { RevealedRumor } from '../../core/world/SeasonShowHeadlines';
import { diplomacyShowEvents, type DiplomacyWorldEvent } from '../../core/world/SeasonShowWorldDiplomacy';
import { setParadeAboutYou } from '../../core/world/ParadeAboutYou';
import { ownerChangeFxOn } from '../../core/world/OwnerChangeFx';
import { PARADE_TEXTS } from '../../core/world/SeasonParade';
import { setSeasonWorldNews, worldNewsLines } from '../../core/world/SeasonWorldNews';
import { withoutSimulatedCaptures, worldTableOn, currentWorldTable, playerCityIds } from '../../core/world/CityStartOwners';
import { cityZhFallback } from '../../core/world/CityZhNames';
import { cityName } from './anim/WorldMapCityNames';
import { isKnownLord, seasonLordName, TRIBE_CAMPS } from './SeasonLordNames';
import { PLAYER_OWNER_ID } from '../../core/systems/HallMapOwnership';
import { relationTier, type NationState } from '../../core/systems/RivalNations';
import { RECENT_EVENT_SEASONS, recordsFromGraded, type CityEventRecord } from '../../core/world/CityRecentEvents';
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
    /** 已經過完的季數（GameSession.seasonsElapsed）；沒有就當作從頭開始 */
    readonly seasonsElapsed?: number;
    /** 季事件總線（唯讀）；大勢外交併入演出用 */
    peekWorldEvents?(): readonly DiplomacyWorldEvent[];
    /** 諸侯邦交（GameSession.rivals）；「先演和你有關的事」用來認盟友與宿敵 */
    readonly rivals?: { readonly nations: readonly Pick<NationState, 'id' | 'relation' | 'allied'>[] };
}

/** 訂閱「本季天下大勢已結算」；回傳值不使用（只掛一次） */
export type WorldReportSubscriber = (listener: () => void) => void;

/**
 * 歸屬還原旗標：season-show-tuning 的 restoreOwners（預設 false），驗收可用網址 ?restoreOwners=1。
 * 大廳勢力圖的州色由存檔的各勢力領地數推算，季末世界是另一套只供顯示的推演；兩邊未統一前以存檔為準，不把推演結果蓋回大地圖。
 */
function restoreOwnersOn(tuning: unknown): boolean {
    if ((tuning as { restoreOwners?: boolean }).restoreOwners === true) return true;
    const search = (globalThis as { location?: { search?: string } }).location?.search ?? '';
    return /[?&]restoreOwners=1(&|$)/.test(search);
}

/** 先演和你有關的事：season-show-tuning 的 aboutYouFirst（預設 false），驗收可用網址 ?aboutYouFirst=1 */
function aboutYouFirstOn(tuning: unknown): boolean {
    if ((tuning as { aboutYouFirst?: boolean }).aboutYouFirst === true) return true;
    const search = (globalThis as { location?: { search?: string } }).location?.search ?? '';
    return /[?&]aboutYouFirst=1(&|$)/.test(search);
}

/**
 * 季末演出的真實事件佇列（交易／送禮／外交／會盟，取自 GameSession.peekWorldEvents）：預設開啟，
 * 佇列沒有事件就不播。season-show-tuning 的 worldDiplomacy 設為 false 才關。
 */
function worldDiplomacyOn(tuning: unknown): boolean {
    return (tuning as { worldDiplomacy?: boolean }).worldDiplomacy !== false;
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

interface SeasonWorldLink {
    readonly sink: (ctx: { seasonIndex: number }) => void;
    /** 已算完的季數 */
    seasons(): number;
    /** 把目前歸屬同步給地圖入口 */
    sync(): void;
}

/** 目前掛著的季末世界：同一份存檔只建一次，重進大廳時只換地圖入口 */
let live: { session: SeasonSinkSession; clanUuid: string; entry: WorldMapEntry; canShow: () => boolean; link: SeasonWorldLink | null; randomEvents: boolean } | null = null;
/** 開發驗收（__seasonCycleDemo）時強制演出，不看使用者的自動演開關。 */
let forceShow = false;

/**
 * 掛上季末世界。可重複呼叫：同一份存檔只換地圖入口並補上歸屬；換了存檔、或季數和世界對不上（讀了較早或較晚的檔）就重建。
 * canShow 回 false（直式）時不播演出，歸屬照樣更新。
 */
export function mountSeasonAutoShow(
    session: SeasonSinkSession, entry: WorldMapEntry, onWorldReport?: WorldReportSubscriber, canShow: () => boolean = () => true,
    randomEvents: boolean = SEASON_RANDOM_EVENTS_SHOW,
): void {
    registerCycleDemoHook(session, entry);
    if (live && live.session === session && live.clanUuid === session.clanUuid && live.randomEvents === randomEvents
        && (!live.link || live.link.seasons() === (session.seasonsElapsed ?? live.link.seasons()))) {
        const sameMap = live.entry === entry;
        live.entry = entry;
        live.canShow = canShow;
        // 同一張地圖還在播演出：這一季的換主由演出逐城播，現在同步會提前全部換色
        if (!(sameMap && entry.isSeasonShowRunning)) live.link?.sync();
        return;
    }
    const mine: NonNullable<typeof live> = { session, clanUuid: session.clanUuid, entry, canShow, link: null, randomEvents };
    live = mine;
    // 舊世界先卸下，載入期間換季不會推進到別份存檔的世界
    session.setSeasonWorldSink(null);
    buildSeasonSink(session, () => mine.entry, onWorldReport, () => mine.canShow(), randomEvents).then((link) => {
        if (live !== mine) return;
        mine.link = link;
        session.setSeasonWorldSink(link.sink);
        link.sync();
    }).catch(() => {
        if (live === mine) live = null;
    });
}

/**
 * 開發驗收：用獨立的季序（不影響真實存檔）連播 n 季，傳聞字卡與季名可在網頁建置上看到。
 * 在大廳的瀏覽器主控台呼叫 __seasonCycleDemo(8)。
 */
function registerCycleDemoHook(session: SeasonSinkSession, entry: WorldMapEntry): void {
    (globalThis as { __seasonCycleDemo?: (n?: number) => void }).__seasonCycleDemo = (n?: number) => {
        const demoSession: SeasonSinkSession = {
            setSeasonWorldSink: () => { /* 不掛回 session */ },
            clanUuid: 'season-cycle-demo',
            playerHallMapSeat: session.playerHallMapSeat,
            swornState: () => session.swornState(),
        };
        // 開發驗收用：這裡明確開啟亂數事件，不受正式路徑預設影響
        buildSeasonSink(demoSession, () => entry, undefined, () => true, true).then(({ sink }) => {
            const total = typeof n === 'number' && n > 0 ? Math.floor(n) : 4;
            forceShow = true;
            for (let i = 0; i < total; i++) {
                setTimeout(() => sink({ seasonIndex: i }), i * 16000);
            }
            setTimeout(() => { forceShow = false; }, total * 16000);
        });
    };
}

function buildSeasonSink(
    session: SeasonSinkSession, entryOf: () => WorldMapEntry, onWorldReport?: WorldReportSubscriber, canShow: () => boolean = () => true,
    randomEvents: boolean = SEASON_RANDOM_EVENTS_SHOW,
): Promise<SeasonWorldLink> {
    return Promise.all([
        loadJson('data/world-geo.v1'),
        loadJson('data/hall-map/hall-map-events'),
        loadJson('data/season-event-gen.provisional'),
        loadJson('data/season-show-tuning'),
        loadJson('data/season-show-grading'),
        loadJson('data/generals'),
        loadJson('data/frontier-raids.provisional'),
    ]).then(([geo, hall, genRaw, tuning, grading, generals, raidRaw]) => {
        const seat = session.playerHallMapSeat;
        // 「從誰手上」和大地圖讀同一份城主表
        const world = {
            ...buildSeasonCycleWorld(geo as WorldGeoLike, (hall as { nationSeats?: Record<string, string> }).nationSeats ?? {}, {}),
            startOwners: currentWorldTable(seat).cityOwner,
        };
        // 我軍只算真的擁有的城；不被演成易主的範圍另含整個根據地州
        const homeCityIds = playerCityIds(seat);
        const shieldedCityIds = Array.from(new Set([...world.cities.filter((c) => c.province === seat).map((c) => c.id), ...homeCityIds]));
        const cycle = createSeasonCycle({
            world, params: normalizeGenParams(genRaw), seed: seasonSeedOf(session.clanUuid), startSeason: 0,
            // 邊疆部族劫掠：只用於演出與季末小報（PROG-2-12335），不改城池／兵力／存檔
            frontier: normalizeRaidParams(raidRaw),
            // 玩家根據地州的城不演被攻下或倒戈（PROG-2-12767），演出、小報、資訊卡同一份來源
            shieldedCityIds,
            // 亂數易主／攻城等事件預設不產生（SEASON_RANDOM_EVENTS_SHOW），正式路徑只演真實紀錄
            randomEvents,
        });
        // 補算到上一季（不播演出）；結果由玩家 id 與季數決定，和一路玩下來相同
        const elapsed = session.seasonsElapsed ?? 0;
        const dipOn = worldDiplomacyOn(tuning);
        // 開局城主表開著時一律不把推演的歸屬蓋回地圖
        const restore = restoreOwnersOn(tuning) && !worldTableOn();
        // 不還原歸屬時，地圖以存檔為準：沒在地圖上演過的易主不能寫進資訊卡，否則文字和州色互相矛盾
        const mapVisible = (rs: CityEventRecord[]): CityEventRecord[] => (restore ? rs : rs.filter((x) => x.kind !== 'captured' && x.kind !== 'defection'));
        // 逐季補算（結果與一次補算相同），近三季的大事順便留下給資訊卡
        let records: CityEventRecord[] = [];
        let current: number | null = elapsed > 0 ? elapsed - 1 : null;
        for (let s = 0; s < elapsed; s++) {
            const st = cycle.step(s);
            if (s >= elapsed - RECENT_EVENT_SEASONS) records = records.concat(recordsFromGraded(st.graded, s, dipOn));
        }
        records = mapVisible(records);
        let cityNation = cycle.state.cityNation;
        const syncOwners = (owners = cityNation): void => {
            if (!restore) return;
            // 地圖入口失效時不能連累本季演出與後面每一季
            try {
                entryOf().syncCityOwners(changedOwners(world.startOwners, owners));
            } catch (e) {
                console.warn('[SeasonCycleMount] 同步城池歸屬失敗，略過這次', e);
            }
        };
        const pushEvents = (): void => {
            try {
                entryOf().setCityRecentEvents(records, current);
            } catch (e) {
                console.warn('[SeasonCycleMount] 更新近三季大事失敗，略過這次', e);
            }
        };
        const reveal = (recs: CityEventRecord[], season: number): void => {
            current = season;
            records = records.concat(recs).filter((r) => r.season > season - RECENT_EVENT_SEASONS);
            pushEvents();
        };
        // 播演出的季：演完（或下一季開始、重進大廳重算）才公開本季大事，避免資訊卡提前劇透
        let pendingReveal: (() => void) | null = null;
        const credibility: CredibilityParams = parseCredibilityParams(grading);
        const rumor: RumorParams = parseRumorParams(grading);
        const worldGeo = createWorldGeo(geo);
        const hops: HopsFinder = hopsFromWorldGeo(worldGeo);
        if (dipOn && session.peekWorldEvents) {
            const evs = session.peekWorldEvents();
            for (let s = Math.max(0, elapsed - RECENT_EVENT_SEASONS); s < elapsed; s++) {
                const dip = diplomacyShowEvents(evs.filter((e) => e.season === s + 1), (n) => worldGeo.seatCityOf(n), homeCityIds[0]);
                records = records.concat(recordsFromGraded(dip, s, true));
            }
        }
        const factionOf: Record<string, string> = {};
        const generalList: { id: string; faction?: string }[] = (generals as { id: string; faction?: string }[] | null) ?? [];
        for (const g of generalList) {
            if (g.faction) factionOf[g.id] = g.faction;
        }
        const swapPool = Array.from(new Set(Object.values(world.startOwners))).filter((n) => n !== PLAYER_OWNER_ID).sort();
        const newsOf = (graded: SeasonCycleStep['graded'], rumors: RumorRecord[]): string[] => {
            // 小報寫不出來時照舊出刊，不能連累換季
            try {
                return worldNewsLines(tuning as SeasonShowStageTuning, {
                    events: graded, rumors, pos: () => null, cityOwner: new Map(),
                    cityName: (id) => {
                        const c = worldGeo.cityById(id);
                        return c ? cityName(c) : cityZhFallback(id);
                    },
                    lordName: seasonLordName,
                    text: (key) => tr(key, PARADE_TEXTS[key] ?? key),
                    ...(ownerChangeFxOn(tuning) ? { ownerChange: { isKnown: isKnownLord } } : {}),
                }, TRIBE_CAMPS);
            } catch (e) {
                console.warn('[SeasonCycleMount] 天下大事寫不進小報，略過這季', e);
                return [];
            }
        };
        let rumorState: RumorFeedState = EMPTY_RUMOR_FEED;
        // 大勢事件在換季中段才產生，晚於 sink：旗標開時先扣住本季演出，等結算通知再併入
        let held: (() => void) | null = null;
        onWorldReport?.(() => { const run = held; held = null; run?.(); });
        const sink = createSeasonCycleSink(cycle, (full) => {
            // 開關關著時 graded 就是原陣列
            const step: SeasonCycleStep = { ...full, graded: withoutSimulatedCaptures(full.graded) };
            held?.();
            held = null;
            pendingReveal?.();
            pendingReveal = null;
            syncOwners();
            cityNation = step.state.cityNation;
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
            const show = (graded: SeasonCycleStep['graded']): void => {
                // 邦交每季會變，開演前重新認一次；旗標關時清掉，演出照舊
                const idsOf = (tier: string): string[] => (session.rivals?.nations ?? []).filter((n) => relationTier(n) === tier).map((n) => n.id);
                setParadeAboutYou(aboutYouFirstOn(tuning)
                    ? { playerLordId: PLAYER_OWNER_ID, playerCityIds: homeCityIds, allyIds: idsOf('ally'), rivalIds: idsOf('nemesis') }
                    : null);
                const recs = recordsFromGraded(graded, step.seasonIndex, dipOn);
                let done = false;
                const stage = entryOf();
                // 演出途中重進大廳會換新地圖，新地圖沒演過本季易主
                const publish = (): void => { if (!done) { done = true; reveal(entryOf() === stage ? recs : mapVisible(recs), step.seasonIndex); } };
                const shown = canShow() && showStep(entryOf(), tuning as SeasonShowStageTuning, { ...step, graded }, feed.rumorRecords, feed.revealed, publish);
                if (shown) pendingReveal = publish;
                else { syncOwners(); reveal(mapVisible(recs), step.seasonIndex); }
                // 沒播演出（直式、關掉自動演出）：本季大事改寫進季末小報；播了就不重複寫
                setSeasonWorldNews(session.clanUuid, step.seasonIndex, shown ? [] : newsOf(graded, feed.rumorRecords));
            };
            if (!onWorldReport || !session.peekWorldEvents || !worldDiplomacyOn(tuning)) {
                show(step.graded);
                return;
            }
            const release = (): void => {
                const season = step.seasonIndex + 1;
                const world = (session.peekWorldEvents?.() ?? []).filter((e) => e.season === season);
                show([...step.graded, ...diplomacyShowEvents(world, (n) => worldGeo.seatCityOf(n), homeCityIds[0])]);
            };
            held = release;
        });
        return { sink, seasons: () => cycle.nextSeason, sync: () => { syncOwners(); records = mapVisible(records); pushEvents(); } };
    });
}

/** 開演出；回傳有沒有真的開（沒開的話本季換主要由呼叫端直接同步） */
function showStep(
    entry: WorldMapEntry,
    tuning: SeasonShowStageTuning,
    step: SeasonCycleStep,
    rumorRecords: RumorRecord[],
    revealed: RevealedRumor[],
    onFinish?: () => void,
): boolean {
    if ((!forceShow && !isSeasonAutoShowOn()) || (step.graded.length === 0 && revealed.length === 0)) return false;
    return !!entry.openSeasonShow(
        toShowScriptInput({ tuning, rumorRecords, revealed }, step),
        { seasonLabel: seasonNameOf(step.seasonIndex), seasonIndex: step.seasonIndex, ...(onFinish ? { onFinish } : {}) },
    );
}
