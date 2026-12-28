/**
 * WorldMapEntry — 大廳進天下大地圖的入口（PROG-2-12206）。
 *
 * - open()：取得或建立 WorldMapPanel（掛在 Canvas，置頂），第一次開啟時載入 world-geo.v1 給城標。
 * - setMarks()：大廳勢力圖的州色標記（HallMapOwnerMark）同步給大地圖：州色疊層與城旗色。
 * - 開發旗標：網址參數 worldMapDemo=1 → 自動開啟並同時試播 army、duel、flag 各一組。
 */
import { PREVIEW } from 'cc/env';
import { previewOnlySearch } from '../../core/systems/PreviewUrl';
import { JsonAsset, Node, find, resources } from 'cc';
import { createWorldGeo } from '../../core/world/WorldGeo';
import { PLAYER_OWNER_ID, type HallMapOwnerMark } from '../../core/systems/HallMapOwnership';
import { WorldMapPanel } from './WorldMapPanel';
import type { SeasonShowStartOptions } from './SeasonShowLayer';
import { pushClockSeason } from '../../core/world/WorldSeasonFx';
import { services } from '../../core/managers/ServiceLoader';
import type { SeasonParadeLayer } from './SeasonParadeLayer';
import type { ShowScriptInput } from '../../core/world/SeasonShowStage';
import { nationName } from './anim/WorldMapNationNames';
import { applyCityOwnerChange, nationOfActor } from './anim/WorldMapCityOwners';
import { publishedWorldTable } from '../../core/world/CityStartOwners';
import { historyLines, recordOwnerChange, type CityOwnerHistory } from '../../core/world/CityOwnerHistory';
import { recentEventLines, type CityEventRecord } from '../../core/world/CityRecentEvents';
import { provinceFlipOf } from '../../core/world/OwnerChangeFx';
import { exiledLordsOf } from '../../core/world/ExiledLords';
import { IntelGranaryPanel } from '../components/IntelGranaryPanel';
import { createIntelGranaryPort, type IntelGranarySession } from '../components/IntelGranaryPort';
import { granaryOn, intelOn, playerCityIds } from '../../core/world/CityStartOwners';
import { tr } from './anim/WorldMapI18n';
import { asWarSource, buildWarPlan, mergeWarEvents, type WarSource } from '../../core/world/WorldWarShow';
import type { LordWorldEvent } from '../../shared/lords/WorldRules';
import { currentWorldTable, type WorldTableView } from '../../core/world/CityStartOwners';
import { freshCaptures } from '../../core/world/WorldTerritory';
import type { WorldWar } from '../../shared/lords/WorldTruth';
import cityTable from '../../../resources/data/world-city-start-owner.v1.json';
import { seenWarKeys } from './WorldWarShowLayer';
import { isSeasonAutoShowOn } from './SeasonAutoShowPref';
import { makeSampleJob } from './anim/WorldMapQaHook';
import { isQaWorldMapOpenRequested } from './WorldMapQaOpen';
import { defaultKeyValueStore } from '../../core/api/remote/ServerLink';
import type { AnimKind, WorldGeo } from './anim/WorldMapContracts';
import { cityEventIdsOf, withBattleTargetCity } from '../../core/world/CityEventMarks';
import garrisonJson from '../../../resources/data/city-garrison-grain.provisional.json';
import { garrisonIndex } from './CityGarrison';
import type { HallMapEvent } from '../../core/systems/HallMapFocusPlanner';

/** 有沒有還沒演過的戰事（開關關著時兩個查詢都是空的） */
function hasNews(source: WarSource, season: number): boolean {
    const names = { lordName: (id: string): string => id, cityName: (id: string): string => id };
    const cityIds = Object.values(cityTable.cities).reduce<string[]>((all, c) => all.concat(Object.keys(c)), []);
    return !!buildWarPlan(source, names, cityIds, season, seenWarKeys(season));
}

/** 城池易主插旗動畫秒數（暫定 provisional） */
const CAPTURE_FLAG_SEC = 2.2;

export class WorldMapEntry {
    private _panel: WorldMapPanel | null = null;
    private _geoRequested = false;
    /** 玩家根據地州：開局城主表照它算 */
    private _seat = '';
    private _geo: WorldGeo | null = null;
    /** 勢力色（大寫 #RRGGBB）→ 勢力 id；來自 hall-map-events.json 的 worldMapColors */
    private readonly _nationByColor = new Map<string, string>();
    private _nationsRequested = false;
    /** 季末城池易主的即時歸屬（城 id → 勢力 id；PROG-2-12263） */
    private _cityForced: Record<string, string> = {};
    /** 州座表（hall-map-events.nationSeats）：勢力 → 州 id，用來判定流亡君主與其所在州（PROG-2-12300） */
    private _nationSeats: Record<string, string> = {};
    private _events: readonly HallMapEvent[] = [];
    /** 逐城近 3 筆易主紀錄（PROG-2-12274）與目前季序（0 起算；不知道時 null，紀錄只顯示原→新） */
    private _ownerHistory: CityOwnerHistory = {};
    private _seasonIndex: number | null = null;
    /** 資訊卡「近三季大事」：已可公開的紀錄與目前季序（播演出的那一季演完才併入，不提前劇透） */
    private _recentRecords: readonly CityEventRecord[] = [];
    private _recentCurrent: number | null = null;

    constructor(private readonly _fallbackParent: Node) {}

    /** 開啟全螢幕大地圖（可由面板自己的關閉鈕關閉）；有還沒演過的戰事就演。 */
    open(): WorldMapPanel | null {
        const panel = this._openPanel();
        // v66：城卡按鈕（打探 intelOn／買賣糧 granaryOn）任一開著才掛上回呼
        if (panel && (intelOn() || granaryOn())) panel.setIntelOpener((kind, cityId) => this._openIntelGranary(panel, kind, cityId));
        if (panel) this._playWar(panel, false);
        return panel;
    }

    /** v66 頂欄糧草點擊：開大地圖並直接進糧倉畫面。只由大廳接收端在 worldTableOn 開著時呼叫。 */
    openGranaryFromTopbar(): void {
        const panel = this.open();
        if (!panel) return;
        this._openIntelGranary(panel, 'granary', playerCityIds(this._seat)[0] ?? '');
    }

    private _granaryPanel: IntelGranaryPanel | null = null;
    /** 目前開著的打探／糧倉畫面對應的城（面板快取一次，每次開都更新這格） */
    private _intelCityId = '';

    /** 打探對象＝該城的城主（非玩家）；己方城或無主城回 null，消息鈕停用 */
    private _intelNationId(): string | null {
        const owner = this._table().cityOwner[this._intelCityId];
        if (!owner || owner === PLAYER_OWNER_ID) return null;
        return owner;
    }

    /** 開情報＋糧倉畫面；畫面只經 IntelGranaryPort 取數字 */
    private _openIntelGranary(panel: WorldMapPanel, kind: 'intel' | 'granary', cityId: string): void {
        const session = services().session as unknown as IntelGranarySession;
        const nations = session.rivals.nations;
        const names = Object.fromEntries(nations.map((n) => [n.id, nationName(n.id) ?? n.id]));
        this._intelCityId = cityId;
        if (!this._granaryPanel) {
            this._granaryPanel = new IntelGranaryPanel(createIntelGranaryPort(session, {
                nationId: () => this._intelNationId(),
                header: () => ({ city: this._intelCityId || null, faction: null, distance: null }),
                names: () => names,
                tr: (key, zhTW) => { const v = services().i18n.t(key); return v && v !== key ? v : zhTW; },
                locale: () => 'zh-TW',
            }));
        }
        // 'intel'＝打探，'granary'＝買賣糧；目前畫面只有一頁，兩者都開同一頁（情報區、糧倉區各自由面板決定）
        void kind;
        this._granaryPanel.show(panel.node);
    }

    /** 快轉中逐季收下、還沒演的事件 */
    private _heldWar: LordWorldEvent[] = [];

    /**
     * 換季完成後呼叫：本季有戰事（或玩家剛打下城）才開地圖演，演完按掉就回原畫面；沒有就完全不跳。
     * collectOnly＝快轉中，只收下這季的事件，停下來再合演一次。
     */
    playWarShow(collectOnly = false): void {
        if (collectOnly) {
            const now = this._warInput();
            if (now) this._heldWar = [...now.source.peekLordWorldEvents()];
            return;
        }
        const war = this._warInput();
        if (!war || !isSeasonAutoShowOn() || this.isSeasonShowRunning || !hasNews(war.source, war.season)) return;
        const wasOpen = this._panel?.isOpen ?? false;
        const panel = this._openPanel();
        if (panel) this._playWar(panel, !wasOpen);
    }

    private _warInput(): { source: WarSource; season: number } | null {
        try {
            const session = services().session;
            const source = asWarSource(session);
            if (!source) return null;
            const season = (session as { seasonsElapsed?: number }).seasonsElapsed ?? NaN;
            const events = mergeWarEvents(this._heldWar, source.peekLordWorldEvents(), season);
            return { source: { peekLordWorldEvents: () => events, peekLordWorldWar: (id) => source.peekLordWorldWar(id) }, season };
        } catch {
            return null;
        }
    }

    private _playWar(panel: WorldMapPanel, closeAfter: boolean): void {
        const war = this._warInput();
        if (!war || !hasNews(war.source, war.season)) return;
        panel.playWarShow(war.source, war.season, closeAfter);
        this._heldWar = [];
    }

    private _openPanel(): WorldMapPanel | null {
        const parent = find('Canvas') ?? this._fallbackParent;
        if (!parent) return null;
        const panel = WorldMapPanel.ensure(parent);
        this._panel = panel;
        panel.onCityCaptured = (c) => {
            const nation = nationOfActor(c.attackerId, this._nationColors());
            if (nation) this.applyCityOwnerChange(c.cityId, nation);
        };
        panel.node.setSiblingIndex(parent.children.length - 1);
        try {
            this._seat = services().session.playerHallMapSeat;
        } catch {
            this._seat = ''; // 還沒有對局：照不含玩家根據地的開局表
        }
        panel.setTerritoryBase(this._table().cityOwner);
        panel.show();
        // 季節只來自 GameClock；每次開啟都重讀（換季後下次開圖即更新），讀不到就不演
        pushClockSeason(panel, () => services().session.gameTime);
        this._loadGeo(panel);
        this._loadNations();
        this._applyMarks();
        this._pushFreshCaptures();
        this._pushRecentEvents();
        return panel;
    }

    /** 季末天下演出入口：開大地圖並演出（ShowScriptInput 由結算端組好；開發驗收用 ?seasonShowDemo=1，見 SeasonShowEntry）。 */
    openSeasonShow(
        input: ShowScriptInput,
        extra: Pick<SeasonShowStartOptions, 'seasonLabel' | 'onFinish' | 'onAction' | 'onCityCaptured'> & { seasonIndex?: number },
    ): SeasonParadeLayer | null {
        if (typeof extra.seasonIndex === 'number') this.setSeasonIndex(extra.seasonIndex);
        const wasOpen = this._panel?.isOpen ?? false;
        const panel = this._openPanel();
        if (!panel) return null;
        const layer = panel.openSeasonShow(input, extra);
        if (!wasOpen) {
            // 沒東西可演就別留一張地圖蓋住換季彈窗
            if (layer) panel.closeWhenShowDone();
            else panel.hide();
        }
        return layer;
    }

    /** 季末演出（含結尾清單）還開著；這時歸屬由演出逐城播，不要整份同步。 */
    get isSeasonShowRunning(): boolean {
        return this._panel?.isSeasonShowRunning ?? false;
    }

    /** 目前季序（絕對季序，0 起算；春夏秋冬 = 0～3）；資訊卡的易主紀錄用它算「去年秋」。 */
    setSeasonIndex(season: number | null): void {
        this._seasonIndex = season;
        this._pushHistory();
    }

    /** 把逐城易主紀錄組成文字行送給面板（沒有紀錄的城不送）。 */
    private _pushHistory(): void {
        if (!this._panel) return;
        const lines: Record<string, string[]> = {};
        Object.keys(this._ownerHistory).forEach((cityId) => {
            const l = historyLines(this._ownerHistory, cityId, this._seasonIndex, nationName, tr);
            if (l.length > 0) lines[cityId] = l;
        });
        this._panel.setCityOwnerHistory(lines);
        this._pushRecentEvents();
    }

    /** 換成最新的可公開大事紀錄（current＝最後一個已公開的季序）；重進大廳時整份重送。 */
    setCityRecentEvents(records: readonly CityEventRecord[], current: number | null): void {
        this._recentRecords = records;
        this._recentCurrent = current;
        this._pushRecentEvents();
    }

    private _pushRecentEvents(): void {
        if (!this._panel) return;
        const lines: Record<string, string[]> = {};
        const cities = new Set(this._recentRecords.map((r) => r.cityId));
        cities.forEach((cityId) => {
            const l = recentEventLines(this._recentRecords, cityId, this._recentCurrent, this._ownerHistory, nationName, tr);
            if (l.length > 0) lines[cityId] = l;
        });
        this._panel.setCityRecentEvents(lines);
    }

    /** 大廳勢力圖更新時重畫；城主一律照城主表，不從州色反推。 */
    setMarks(_marks: readonly HallMapOwnerMark[]): void {
        this._applyMarks();
    }

    /** 本季剛換手的城（金邊）：依真實戰事紀錄與本季事件，不另存檔。 */
    private _pushFreshCaptures(): void {
        try {
            const session = services().session as unknown as {
                seasonsElapsed?: number; peekLordWorldWars?(): readonly WorldWar[]; peekLordWorldEvents?(): readonly LordWorldEvent[];
            };
            this._panel?.setFreshCaptures(freshCaptures(
                session.peekLordWorldWars?.() ?? [], session.peekLordWorldEvents?.() ?? [], session.seasonsElapsed ?? NaN,
            ));
        } catch {
            this._panel?.setFreshCaptures([]);
        }
    }

    /** 城主表（天下只有一份真相：旗、資訊卡、地盤同一份），含遊戲裡發生的易主。 */
    private _table(): WorldTableView {
        return currentWorldTable(this._seat, this._cityForced);
    }

    /** 換季事件（大廳勢力圖的地圖事件）→ 大地圖城旁標記；沒有地理資料前先記下，載入後再算。 */
    setCityEvents(events: readonly HallMapEvent[]): void {
        this._events = events;
        this._applyCityEvents();
    }

    private _applyCityEvents(): void {
        if (!this._panel || !this._geo) return;
        const geo = this._geo;
        const garrison = garrisonIndex(garrisonJson);
        const events = withBattleTargetCity(this._events, geo, (id) => garrison.get(id)?.troops);
        this._panel.setCityEvents(cityEventIdsOf(events, (p) => geo.capitalOf(p)));
    }

    /** 網址帶 worldMapDemo=1 時自動開啟並試播三種動畫。 */
    runDemoIfFlagged(): void {
        if (!WorldMapEntry.demoFlagged()) return;
        const panel = this.open();
        if (!panel) return;
        const kinds: AnimKind[] = ['army', 'duel', 'flag'];
        setTimeout(() => kinds.forEach((k) => panel.play(makeSampleJob(k))), 1200);
    }

    /** QA 掛鉤：預覽模式＋網址 qaWorldMap=1 才為真，大廳進來後自動開大地圖。 */
    static qaOpenFlagged(): boolean {
        try {
            const search = (globalThis as { location?: { search?: string } }).location?.search ?? '';
            const stored = defaultKeyValueStore()?.getItem('PREVIEW_MODE') ?? null;
            return isQaWorldMapOpenRequested(search, stored);
        } catch {
            return false;
        }
    }

    static demoFlagged(): boolean {
        try {
            const search = (globalThis as { location?: { search?: string } }).location?.search ?? '';
            return /[?&]worldMapDemo=1(&|$)/.test(previewOnlySearch(PREVIEW, search));
        } catch {
            return false;
        }
    }

    private _nationColors(): Record<string, string> {
        const nationColors: Record<string, string> = {};
        this._nationByColor.forEach((id, hex) => { nationColors[id] = hex; });
        return nationColors;
    }

    /**
     * 城池易主（季末演出播到「失城」事件時呼叫；PROG-2-12263）：
     * 更新逐城歸屬、重算該州底色（多數持有者），城標換色，並在城上播一次插旗（舊色漸變成新色）。
     * 回傳是否真的換了主（沒資料、勢力不認得、歸屬沒變都回 false）。
     */
    applyCityOwnerChange(cityId: string, nationId: string): boolean {
        // 開局城主表開著時，城主只認那張表
        if (!this._geo || publishedWorldTable()) return false;
        const nationColors = this._nationColors();
        const before = this._table();
        const change = applyCityOwnerChange({
            cities: this._geo.cities, provinceNation: {}, nationColors, overrides: {}, forced: before.cityOwner,
        }, cityId, nationId);
        if (!change) return false;
        const forced = { ...this._cityForced, [cityId]: nationId };
        // 存檔裡玩家擁有的城不因演出事件換主
        if (currentWorldTable(this._seat, forced).cityOwner[cityId] !== nationId) return false;
        const pid = change.provinceId;
        const colorOf = (t: WorldTableView): string => nationColors[t.provinceOwner[pid]];
        const oldColor = colorOf(before);
        this._cityForced = forced;
        const newColor = colorOf(this._table());
        if (oldColor !== newColor) {
            const flip = provinceFlipOf(pid, oldColor, newColor, this._nationByColor);
            if (flip) this._panel?.noteProvinceFlip(flip);
        }
        this._ownerHistory = recordOwnerChange(this._ownerHistory, cityId, {
            season: this._seasonIndex, fromNation: change.fromNation, toNation: nationId,
        });
        this._applyMarks();
        this._pushHistory();
        const at = this._geo.cityPoint(cityId);
        if (this._panel && at) {
            this._panel.play({
                id: `capture|${cityId}|${nationId}`,
                kind: 'flag',
                durationSec: CAPTURE_FLAG_SEC,
                path: [at],
                colorHex: change.toColor,
                cityId,
                ...(change.fromColor ? { fromColorHex: change.fromColor } : {}),
            });
        }
        return true;
    }

    /**
     * 整份換成季末世界目前的歸屬（只含和開局不同的城；PROG-2-12627）：重開遊戲、重進大廳、沒播演出時用。
     * 只換顏色與持有者，不播插旗、不寫易主紀錄。
     */
    syncCityOwners(changed: Readonly<Record<string, string>>): void {
        const ids = Object.keys(changed);
        if (ids.length === Object.keys(this._cityForced).length && ids.every((c) => this._cityForced[c] === changed[c])) return;
        this._cityForced = { ...changed };
        this._applyMarks();
    }

    /** 示範用：先把城池歸屬設成指定勢力（沒有大廳勢力圖時，失城易主才知道「從誰手上」）。 */
    seedCityOwner(cityId: string, nationId: string): void {
        this._cityForced = { ...this._cityForced, [cityId]: nationId };
        this._applyMarks();
    }

    private _applyMarks(): void {
        if (!this._panel) return;
        const table = this._table();
        const nationColors = this._nationColors();
        const provinceColors: Record<string, string> = {};
        for (const [pid, id] of Object.entries(table.provinceOwner)) if (nationColors[id]) provinceColors[pid] = nationColors[id];
        const cityOwners: Record<string, { colorHex: string; name?: string; nationId?: string }> = {};
        for (const [cityId, id] of Object.entries(table.cityOwner)) {
            if (nationColors[id]) cityOwners[cityId] = { colorHex: nationColors[id], name: nationName(id), nationId: id };
        }
        this._panel.setTerritoryBase(table.cityOwner);
        this._panel.setOwnership({ provinceColors, cityOwners });
        this._panel.setExiledLords(this._geo ? exiledLordsOf(this._nationSeats, this._geo.cities, table.cityOwner) : []);
        this._applyCityEvents();
    }

    /** 讀勢力色表（州色 → 勢力 id），讓資訊卡顯示勢力名而不是「有主」。 */
    private _loadNations(): void {
        if (this._nationsRequested) return;
        this._nationsRequested = true;
        resources.load('data/hall-map/hall-map-events', JsonAsset, (err, asset) => {
            if (err || !asset) {
                this._nationsRequested = false;
                return;
            }
            const json = asset.json as { worldMapColors?: Record<string, string>; nationSeats?: Record<string, string> } | null;
            this._nationSeats = json?.nationSeats ?? {};
            const colors = json?.worldMapColors ?? {};
            for (const [id, hex] of Object.entries(colors)) this._nationByColor.set(hex.toUpperCase(), id);
            this._applyMarks();
        });
    }

    private _loadGeo(panel: WorldMapPanel): void {
        if (this._geoRequested) return;
        this._geoRequested = true;
        resources.load('data/world-geo.v1', JsonAsset, (err, asset) => {
            if (err || !asset) {
                this._geoRequested = false;
                return;
            }
            try {
                const geo = createWorldGeo(asset.json) as unknown as WorldGeo;
                this._geo = geo;
                panel.setGeo(geo);
                panel.setFrontier((asset.json as { frontier?: unknown } | null)?.frontier, geo);
                resources.load('data/frontier-sway.provisional', JsonAsset, (e2, a2) => {
                    if (!e2 && a2) panel.setFrontierSwayParams(a2.json);
                });
                this._applyMarks();
            } catch {
                this._geoRequested = false;
            }
        });
    }
}
