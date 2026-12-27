/** 天下征戰 S0：開局城主表接顯示。開關關著時各畫面和沒有這個功能一樣；開著時大地圖、大廳小圖、諸侯榜對得起來 */
import { setPreviewUrlSwitches } from '../assets/scripts/core/systems/PreviewUrl';
import { campaignBoard, campaignResultScreen } from '../assets/scripts/ui/coreux/CampaignLayout';
import { rivalText } from '../assets/scripts/ui/coreux/RivalText';
import { buildCityHubCityTexts, buildLobbyCityHubView } from '../assets/scripts/ui/core/LobbyCityHubController';
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { buildWorldTableView, publishWorldTable, withoutSimulatedCaptures, worldTableCityCounts, worldTableOn, worldTableView, currentWorldTable, playerCityIds, setSavedWorldCities, setWorldTableOnForTest } from '../assets/scripts/core/world/CityStartOwners';
import { lordsBoardView, type LordsBoardSource } from '../assets/scripts/ui/coreux/LordsBoardModel';
import { lordsSourceOf } from '../assets/scripts/ui/scenes/lobby/LobbyCoreUxModel';
import { provinceOwner } from '../assets/scripts/ui/world/WorldMapProvinceLabels';

const read = (rel: string) => JSON.parse(fs.readFileSync(path.join(__dirname, '..', rel), 'utf8'));
const geo = read('assets/resources/data/world-geo.v1.json') as { cities: { id: string; province: string }[] };
const table = read('assets/resources/data/world-city-start-owner.v1.json');
const hall = read('assets/resources/data/hall-map/hall-map-events.json') as { worldMapColors: Record<string, string>; nationSeats: Record<string, string> };

const source = (rel: string): string => fs.readFileSync(path.join(__dirname, '..', 'assets/scripts', rel), 'utf8');
const session = () => ({
    roster: [], resolveLeadGeneralId: () => '', rivals: lords().world, rivalRulerIds: {}, military: { cityTroops: 0 }, territories: ['a'], playerHallMapSeat: 'jing',
}) as never;

/** 網址帶 ?worldTableOn=1 時跑 run，跑完還原 */
function withFlag(run: () => void): void {
    const g = globalThis as { location?: { search?: string } };
    const before = g.location;
    g.location = { search: '?worldTableOn=1' };
    setPreviewUrlSwitches(true);
    try { run(); } finally { setPreviewUrlSwitches(false); g.location = before; }
}

interface Shot { ownership: unknown; exiled: unknown; territory?: Record<string, string> }
/** 不載入 Cocos 畫面，跑大地圖真正的上色流程，抓它交給面板的內容 */
function mapShot(): { shot: Shot; entry: { applyCityOwnerChange(city: string, nation: string): boolean } } {
    // 執行時才載入：直接 import 會把不完整的 cc 替身拉進型別檢查
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { WorldMapEntry } = require('../assets/scripts/ui/world/WorldMapEntry');
    const shot: Shot = { ownership: null, exiled: null };
    const entry = new WorldMapEntry(null as never);
    const inner = entry as Record<string, unknown> & { _nationByColor: Map<string, string>; _applyMarks(): void };
    inner._panel = { setOwnership: (o: unknown) => { shot.ownership = o; }, setTerritoryBase: (o: Record<string, string>) => { shot.territory = o; }, setExiledLords: (e: unknown) => { shot.exiled = e; }, setCityEvents: () => undefined, play: () => undefined, noteProvinceFlip: () => undefined, setCityOwnerHistory: () => undefined, setCityRecentEvents: () => undefined };
    inner._geo = { cities: geo.cities, capitalOf: () => undefined, cityPoint: () => null };
    inner._nationSeats = hall.nationSeats;
    for (const [id, hex] of Object.entries(hall.worldMapColors)) inner._nationByColor.set(hex.toUpperCase(), id);
    inner._seat = 'jing';
    inner._applyMarks();
    return { shot, entry };
}

const lords = (): LordsBoardSource => ({
    world: { nations: ['wei', 'shu', 'lvbu'].map((id) => ({ id, fallen: false, troops: 1000, territories: id === 'wei' ? 5 : 1, officerRoster: { officers: [] } })) } as never,
    rulerIds: {}, nameOf: () => undefined, me: { id: 'me', name: '我', troops: 900, generalCount: 2, territories: 1 },
});

export function createWorldTableS0Suite(): TestSuite {
    const suite = new TestSuite('WorldTableS0');

    suite.test('開關預設開（資料檔）；強制關時沒有歸屬表、演出事件原封不動', () => {
        assert.equals(true, table.worldTableOn);
        assert.isTrue(worldTableOn());
        setWorldTableOnForTest(false);
        try {
            assert.isFalse(worldTableOn());
            assert.equals(null, worldTableView('jing'));
            const events = [{ kind: 'city_captured' }, { kind: 'alliance' }];
            assert.isTrue(withoutSimulatedCaptures(events) === events);
        } finally {
            setWorldTableOnForTest(null);
        }
    });

    suite.test('開關關著：旗、資訊卡、地盤同一份開局城主表，含實際易主', () => {
        setWorldTableOnForTest(false);
        try {
        publishWorldTable(null);
        const { shot, entry } = mapShot();
        const base = buildWorldTableView('jing');
        const check = (captured: Record<string, string>): void => {
            const got = shot.ownership as { provinceColors: Record<string, string>; cityOwners: Record<string, { nationId?: string }> };
            const land = shot.territory!;
            assert.equals(61, Object.keys(got.cityOwners).length);
            for (const c of geo.cities) {
                assert.equals(captured[c.id] ?? base.cityOwner[c.id], got.cityOwners[c.id].nationId, c.id);
                assert.equals(land[c.id], got.cityOwners[c.id].nationId, c.id);
            }
        };
        check({});
        const got = shot.ownership as { provinceColors: Record<string, string> };
        for (const [p, n] of Object.entries(base.provinceOwner)) assert.equals(hall.worldMapColors[n], got.provinceColors[p], p);
        assert.equals('[]', JSON.stringify(shot.exiled));
        assert.isFalse(entry.applyCityOwnerChange('xuchang', base.cityOwner.xuchang));
        assert.isTrue(entry.applyCityOwnerChange('xuchang', 'wei'));
        check({ xuchang: 'wei' });
        } finally { setWorldTableOnForTest(null); }
    });

    suite.test('開關關著：諸侯榜城池欄仍是領地數', () => {
        setWorldTableOnForTest(false);
        try {
            const rows = lordsBoardView(lords(), (k) => k).rows;
            assert.equals('5,1,1,1', rows.map((r) => r.cities).sort((a, b) => b - a).join());
        } finally { setWorldTableOnForTest(null); }
    });

    suite.test('開局表：61 城各一個主人、城 id 和州別與地圖資料一致、各勢力城數照定案', () => {
        const listed = Object.entries(table.cities as Record<string, Record<string, string>>).flatMap(([p, cs]) => Object.keys(cs).map((c) => `${p}/${c}`));
        assert.equals(geo.cities.map((c) => `${c.province}/${c.id}`).sort().join(), listed.sort().join());
        const count: Record<string, number> = {};
        for (const cs of Object.values(table.cities as Record<string, Record<string, string>>)) for (const n of Object.values(cs)) { count[n] = (count[n] ?? 0) + 1; assert.isTrue(!!hall.worldMapColors[n], n); }
        assert.equals('dongzhuo6,gongsunzan5,kongrong3,liubiao5,liuzhang6,lvbu6,mateng5,nanman4,shu1,sunjian5,taoqian2,wei4,wu5,yuan4',
            Object.entries(count).sort().map(([n, k]) => n + k).join());
    });

    suite.test('13 個根據地：玩家城照表、原主至少留 1 城；徐州開局廣陵歸劉備', () => {
        for (const [seat, mine] of Object.entries(table.playerCities as Record<string, string[]>)) {
            const v = buildWorldTableView(seat);
            assert.equals(mine.length, v.cityCount.player, seat);
            for (const c of mine) assert.equals('player', v.cityOwner[c], c);
            assert.equals(61, Object.keys(v.cityOwner).length, seat);
            // 州只照多數：城數不比別家多的根據地不整州算玩家
            const inSeat = Object.keys((table.cities as Record<string, Record<string, string>>)[seat]);
            const held = inSeat.filter((c) => v.cityOwner[c] === 'player').length;
            const others = inSeat.map((c) => v.cityOwner[c]).filter((n) => n !== 'player');
            const rival = Math.max(0, ...others.map((n) => others.filter((m) => m === n).length));
            assert.equals(held > rival, v.provinceOwner[seat] === 'player', seat);
            for (const nation of Object.keys(hall.nationSeats)) assert.isTrue((v.cityCount[nation] ?? 0) >= 1, `${seat}:${nation}`);
        }
        assert.equals('shu', buildWorldTableView('xu').cityOwner.guangling);
        assert.equals('wu', buildWorldTableView('jing').cityOwner.guangling);
    });

    suite.test('開關關著：諸侯榜資料不帶城數；州名牌不指定勢力時照多數', () => {
        setWorldTableOnForTest(false);
        try {
        assert.equals(undefined, lordsSourceOf(session(), () => undefined).cityCounts);
        } finally { setWorldTableOnForTest(null); }
        const marks = new Map([['a', { colorHex: '#1', name: '甲', nationId: 'a' }], ['b', { colorHex: '#2', name: '乙', nationId: 'b' }], ['c', { colorHex: '#2', name: '乙', nationId: 'b' }]]);
        assert.equals('b', provinceOwner(['a', 'b', 'c'], marks)?.nationId);
        assert.equals('a', provinceOwner(['a', 'b', 'c'], marks, 'a')?.nationId);
    });

    suite.test('各根據地玩家城照定案（主城在第一座）', () => {
        assert.equals('sili:luoyang,hulao,henei yu:xuchang,runan yan:chenliu,puyang xu:xiapi,tan qing:linzi,beihai ji:ye,julu you:jicheng,zhuo bing:jinyang,pingyang,changzi liang:wuwei,anding yi:chengdu,jianguan,hanzhong jing:xiangyang,wan yang:jianye,lujiang jiao:panyu,hepu',
            Object.entries(table.playerCities as Record<string, string[]>).map(([p, c]) => `${p}:${c.join()}`).join(' '));
    });

    suite.test('接線：大廳小圖、季末演出、範例鈕（這三處要開畫面才跑得到，用原始碼守住）', () => {
        const lobby = source('ui/scenes/LobbyScene.ts');
        assert.isTrue(lobby.includes('publishWorldTable(worldTableView(session.playerHallMapSeat') && lobby.includes('buildHallMapOwnerMarks(table?.provinceOwner ?? session.hallMapOwners'));
        const season = source('ui/world/SeasonCycleMount.ts');
        assert.isTrue(season.includes('restoreOwnersOn(tuning) && !worldTableOn()') && season.includes('graded: withoutSimulatedCaptures(full.graded)'));
        const panel = source('ui/world/WorldMapPanel.ts');
        assert.equals(2, panel.split('.active = !this._showing && !worldTableOn();').length - 1);
        assert.equals(2, source('ui/world/WorldMapCityLayer.ts').split('publishedWorldTable()?.provinceOwner[').length - 1);
    });

    suite.test('城主優先序：存檔玩家城 → 戰事結果 → 開局表', () => {
        publishWorldTable(null);
        const captured = { xiangyang: 'wei', changsha: 'wu' };
        const start = buildWorldTableView('jing', new Set(), null, captured);
        assert.equals('wei,wu,player', [start.cityOwner.xiangyang, start.cityOwner.changsha, start.cityOwner.wan].join());
        setSavedWorldCities({ xiangyang: { ownerId: 'player' }, wan: { ownerId: 'wei' } });
        try {
            const view = currentWorldTable('jing', captured);
            assert.equals('player,wei,wu', [view.cityOwner.xiangyang, view.cityOwner.wan, view.cityOwner.changsha].join());
            assert.equals('xiangyang', playerCityIds('jing').join());
        } finally {
            setSavedWorldCities(null);
        }
        assert.equals('xiangyang,wan', playerCityIds('jing').join());
    });

    suite.test('舊存檔沒有 worldCities：null／undefined／缺欄位都不丟例外，現在城主＝開局表', () => {
        publishWorldTable(null);
        const base = JSON.stringify(buildWorldTableView('jing').cityOwner);
        const owners = JSON.parse(base) as Record<string, string>;
        assert.equals('player', owners.xiangyang, '開局表：主城歸玩家');
        assert.equals('dongzhuo', owners.luoyang, '開局表：非玩家城照開局表');
        const saves: unknown[] = [null, undefined, {}, { xiangyang: undefined }, { xiangyang: null }];
        for (const saved of saves) {
            setSavedWorldCities(saved as never);
            try {
                assert.equals(base, JSON.stringify(currentWorldTable('jing').cityOwner), `存檔 ${JSON.stringify(saved)} 城主應同開局表`);
                assert.equals('xiangyang,wan', playerCityIds('jing').join(), `存檔 ${JSON.stringify(saved)} 玩家城`);
            } finally {
                setSavedWorldCities(null);
            }
        }
    });

    suite.test('滅亡勢力的城畫成無主', () => {
        const v = buildWorldTableView('jing', new Set(['lvbu']));
        assert.equals(undefined, v.cityOwner.jinyang);
        assert.equals(undefined, v.cityCount.lvbu);
    });

    suite.test('開關開著：大地圖城主、諸侯榜城數同一份；推演的攻下／倒戈濾掉、地圖不再被它改色', () => {
        withFlag(() => {
            const view = publishWorldTable(worldTableView('jing'))!;
            try {
                const { shot, entry } = mapShot();
                const got = shot.ownership as { cityOwners: Record<string, { nationId: string; name?: string }> };
                for (const [c, n] of Object.entries(view.cityOwner)) assert.equals(n, got.cityOwners[c].nationId, c);
                assert.equals(61, Object.keys(got.cityOwners).length);
                const colors = (shot.ownership as { provinceColors: Record<string, string> }).provinceColors;
                for (const [p, n] of Object.entries(view.provinceOwner)) assert.equals(hall.worldMapColors[n], colors[p], p);
                assert.equals(13, Object.keys(colors).length);
                // 表上每家都有城，沒有流亡君主
                assert.equals('[]', JSON.stringify(shot.exiled));
                // 州名牌和州色同一家（荊州：劉表城較多，算劉表）
                assert.equals('liubiao', view.provinceOwner.jing);
                const marks = new Map(Object.entries(got.cityOwners).map(([c, o]) => [c, { colorHex: "", ...o }] as const));
                for (const [p, n] of Object.entries(view.provinceOwner)) {
                    const ids = geo.cities.filter((c) => c.province === p).map((c) => c.id);
                    assert.equals(n, provinceOwner(ids, marks, n)?.nationId, p);
                }
                assert.equals(view.cityCount.lvbu, lordsSourceOf(session(), () => undefined).cityCounts?.lvbu);
                assert.isFalse(entry.applyCityOwnerChange('xuchang', 'shu'));
                const rows = lordsBoardView({ ...lords(), cityCounts: view.cityCount }, (k) => k).rows;
                assert.equals(view.cityCount.lvbu, rows.find((r) => r.cities === 6 && !r.me)?.cities);
                assert.equals(2, rows.find((r) => r.me)?.cities);
                assert.equals('alliance', withoutSimulatedCaptures([{ event: { kind: 'city_captured' } }, { event: { kind: 'alliance' } }, { event: { kind: 'defection' } }]).map((e) => e.event.kind).join());
                assert.equals('alliance', withoutSimulatedCaptures([{ kind: 'city_captured' }, { kind: 'alliance' }, { kind: 'defection' }]).map((e) => e.kind).join());
            } finally {
                publishWorldTable(null);
            }
        });
    });

    suite.test('外交／征伐面板：有城數寫城數，沒有照舊寫領地', () => {
        const t = rivalText();
        const nations = [{ id: 'wei', troops: 500, territories: 1, relation: 0, atWar: false, allied: false, fallen: false }];
        const textsOf = (cityCounts?: Record<string, number>) => campaignBoard(1920, 1080, {
            nations: nations as never, cityCounts, leader: () => ({ id: 'cao-cao', name: '曹操' }), selected: 'wei', scroll: 0,
            gold: 0, squad: [], left: null, wanted: null, confirming: false, note: '',
        }, t).items.map((i) => (i.k === 'text' ? i.text : '')).join('|');
        assert.isTrue(textsOf().includes('領地 1 塊'), '關著照舊');
        assert.isTrue(textsOf({ wei: 6 }).includes('城 6 座'), '開著寫城數');
        assert.isTrue(!textsOf({ wei: 6 }).includes('領地 1 塊'), '開著不出現舊數字');
    });

    suite.test('征伐結果：開著時不列舊的領地前後數', () => {
        const t = rivalText();
        const result = { nationId: 'wei', win: true, land: true, squad: [], gold: 10, troops: { before: 500, after: 350 }, territories: { before: 1, after: 0 }, relation: { before: 0, after: -20 } };
        const has = (hide: boolean) => campaignResultScreen(1920, 1080, result, { id: 'cao-cao', name: '曹操' }, t, undefined, hide)
            .items.some((i) => i.k === 'text' && i.text === t('ui.rival.ux.their_land', '曹操'));
        assert.isTrue(has(false), '關著照舊');
        assert.isTrue(!has(true), '開著不列');
    });

    suite.test('城池卡：有城數寫城數，沒有照舊寫領地', () => {
        const city = { cityId: 'x', name: '城', region: 'central_plains', specialties: [], priceOffset: { arms: 1, food: 1 } } as never;
        assert.isTrue(buildCityHubCityTexts(city, 1).cityRegion.endsWith('領地 1'), '關著照舊');
        assert.isTrue(buildCityHubCityTexts(city, 1, undefined, 6).cityRegion.endsWith('城 6'), '開著寫城數');
    });

    suite.test('接線：外交、征伐、城池卡都把城數交給畫面', () => {
        const read = (file: string) => fs.readFileSync(path.join(__dirname, '..', 'assets/scripts/ui', file), 'utf8');
        const model = read('scenes/lobby/LobbyRivalModel.ts');
        assert.equals(2, model.split('cityCounts: () => worldTableCityCounts(').length - 1);
        for (const page of ['coreux/DiplomacyPage.ts', 'coreux/CampaignPage.ts']) assert.isTrue(read(page).includes('cityCounts: host.cityCounts?.()'), page);
        assert.isTrue(read('coreux/CampaignPage.ts').includes('insets, !!host.cityCounts?.())'), '結果頁');
        assert.isTrue(read('scenes/LobbyScene.ts').includes('cityCount: worldTableCityCounts('), '城池卡');
    });

    suite.test('worldTableCityCounts：關著回 undefined，開著含玩家、滅亡勢力不列', () => {
        setWorldTableOnForTest(false);
        try { assert.isTrue(worldTableCityCounts('jing', []) === undefined, '關著'); } finally { setWorldTableOnForTest(null); }
        withFlag(() => {
            const all = worldTableCityCounts('jing', [])!;
            assert.equals(buildWorldTableView('jing').cityCount.player, all.player);
            assert.isTrue(all.player > 0 && all.wei > 0, '有城');
            const without = worldTableCityCounts('jing', [{ id: 'wei', fallen: true }])!;
            assert.isTrue(without.wei === undefined, '滅亡不列');
        });
    });

    suite.test('城池卡整張：主城與選城兩條路都寫城數', () => {
        const city = { cityId: 'x', name: '城', region: 'central_plains', specialties: [], priceOffset: { arms: 1, food: 1 } } as never;
        const base = {
            seat: 'jing', leadName: null, officerRank: '', gold: 0, gems: 0, food: 0, cityTroops: 0, cityTroopsCap: 0, totalSeasonsElapsed: 0,
            fame: 0, territoryCount: 1, rivals: { nations: [] } as never, openCategory: null,
        };
        const region = (extra: object) => buildLobbyCityHubView({ ...base, ...extra }).texts.cityRegion;
        assert.isTrue(region({}).endsWith('領地 1'), '主城關著');
        assert.isTrue(region({ cityCount: 6 }).endsWith('城 6'), '主城開著');
        assert.isTrue(region({ city }).endsWith('領地 1'), '選城關著');
        assert.isTrue(region({ city, cityCount: 6 }).endsWith('城 6'), '選城開著');
    });

    return suite;
}
