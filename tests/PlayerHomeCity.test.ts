// @spec-source → 大廳系統.md：城卡、街景、城市地圖顯示玩家自己的城（所在州主城）
import { readFileSync } from 'fs';
import { join } from 'path';
import { assert, TestSuite } from './TestRunner';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { cityProfileOrFirst, parseCityProfileFile } from '../assets/scripts/core/city/CityProfile';
import { homeCityId, homeCityName, placeholderCityIds } from '../assets/scripts/core/world/CityStartOwners';
import { createRivalWorld } from '../assets/scripts/core/systems/RivalNations';
import { buildLobbyCityHubView, cityHubCityInput, nextCityHubView } from '../assets/scripts/ui/core/LobbyCityHubController';
import cityProfiles from '../assets/resources/data/city-profiles.provisional.json';
import marketGoods from '../assets/resources/data/market-goods-provisional.json';

const ROOT = join(__dirname, '..');
const read = (p: string): string => readFileSync(join(ROOT, 'assets/scripts', p), 'utf8');
const noKey = (key: string): string => key;

function sessionAt(seat: string): GameSession {
    const session = new GameSession();
    session.setRosterStore(new InMemoryRosterStore());
    session.setPlayerSeatId(seat);
    return session;
}

function hub(session: GameSession, extra: object = {}) {
    return buildLobbyCityHubView({
        seat: session.playerHallMapSeat, leadName: null, officerRank: '', gold: 0, gems: 0, food: 0,
        cityTroops: 0, cityTroopsCap: 0, totalSeasonsElapsed: 0, fame: 0, territoryCount: 1,
        rivals: createRivalWorld(), openCategory: null, ...extra,
    });
}

export function createPlayerHomeCitySuite(): TestSuite {
    const suite = new TestSuite('PlayerHomeCity (玩家的城)');
    const parsed = parseCityProfileFile(cityProfiles);
    const cities = parsed.ok ? parsed.cities : [];

    suite.test('益州開局：城卡是成都、益州、我軍，不出現洛陽或新野', () => {
        const session = sessionAt('yi');
        assert.equals('chengdu', homeCityId(session.playerHallMapSeat));
        assert.equals('成都', homeCityName(session.playerHallMapSeat, noKey));
        const texts = hub(session, { switchable: false }).texts;
        assert.equals('成都', texts.cityName);
        assert.equals('益州・主城　領地 1', texts.cityRegion);
        assert.equals('我軍', texts.lordFaction);
        assert.equals('陣營　我軍', texts.cityFaction);
        assert.isFalse(hub(session, { switchable: false }).actives.btnCitySwitch, '沒城市資料就藏換城');
    });

    suite.test('翻譯鍵優先；沒給出身與州的舊檔退回荊州襄陽', () => {
        assert.equals('Chengdu', homeCityName('yi', (k) => (k === 'world.city.chengdu' ? 'Chengdu' : k)));
        const old = new GameSession();
        assert.equals('襄陽', homeCityName(old.playerHallMapSeat, noKey));
    });

    suite.test('豫州開局：傳入許昌資料仍寫豫州；切到別城才寫該城資料；物價取許昌', () => {
        const session = sessionAt('yu');
        const xuchang = cities.find((c) => c.cityId === 'xuchang')!;
        const luoyang = cities.find((c) => c.cityId === 'luoyang')!;
        assert.equals('豫州・主城　領地 1', hub(session, { city: xuchang }).texts.cityRegion);
        assert.equals('洛陽', hub(session, { city: luoyang }).texts.cityName);
        assert.equals('xuchang', cityProfileOrFirst(cities, homeCityId(session.playerHallMapSeat))?.cityId);
        assert.equals('chengdu', cityProfileOrFirst(cities, homeCityId('yi'))?.cityId);
        assert.equals('luoyang', cityProfileOrFirst(cities, 'changan')?.cityId, '沒資料仍退回第一座');
    });

    suite.test('自己的城不在輪看清單：換城輪看洛陽、許昌再回自己的城', () => {
        const session = sessionAt('yi');
        let viewed: string | null = null;
        const seen: string[] = [];
        for (let i = 0; i < 4; i++) {
            const view = hub(session, cityHubCityInput(cities, session.playerHallMapSeat, viewed));
            assert.isTrue(view.actives.btnCitySwitch, '換城鈕保留');
            seen.push(`${view.texts.cityName}|${view.texts.citySpecialty ?? ''}`);
            viewed = nextCityHubView(cities, session.playerHallMapSeat, viewed);
        }
        assert.equals('成都| / 洛陽|特產　打鐵・琢玉 / 許昌|特產　耕種・造紙 / 成都|', seen.join(' / '));
    });

    suite.test('自己的城有資料：只在自己的城與另一城間輪；沒別城可看才藏換城', () => {
        const next = nextCityHubView(cities, 'yu', null);
        assert.equals('luoyang', next);
        assert.equals(null, nextCityHubView(cities, 'yu', next));
        assert.equals(null, cityHubCityInput(cities, 'yu', 'xuchang').city, '看自己的城不套別城資料');
        const only = cities.filter((c) => c.cityId === 'xuchang');
        assert.isFalse(cityHubCityInput(only, 'yu', null).switchable);
        assert.isFalse(hub(sessionAt('yu'), cityHubCityInput(only, 'yu', null)).actives.btnCitySwitch);
    });

    suite.test('畫面呼叫端接玩家的城（街景、城市地圖、市場、大廳）', () => {
        const scene = read('ui/life/cocos/LifeProtoScene.ts');
        assert.isTrue(scene.includes('title: `${homeCityName(session.playerHallMapSeat'), '街景頂欄');
        assert.isTrue(scene.includes('cityName: () => homeCityName(services().session.playerHallMapSeat'), '城市地圖');
        assert.isTrue(scene.includes('cityId: this.opts.cityId ?? homeCityId(services().session.playerHallMapSeat)'), '市場');
        assert.isTrue(read('ui/life/cocos/LifeCityMapPanel.ts').includes('`${this.host.cityName()}'), '地圖標題');
        const lobby = read('ui/scenes/LobbyScene.ts');
        assert.isTrue(lobby.includes('...cityHubCityInput(this._cityHubCityProfiles(), session.playerHallMapSeat, this._cityHubCityId),'), '城卡');
        assert.isTrue(lobby.includes('this._cityHubCityId = nextCityHubView(this._cityHubCityProfiles(), services().session.playerHallMapSeat, this._cityHubCityId);'), '換城');
        assert.isFalse(lobby.includes('蜀漢舊部'), '大廳名牌不寫死勢力');
        assert.isTrue(read('ui/core/LobbyHallScreenBinder.ts').includes("applyField('LobbyHallScreen_div_6', view.factionName)"), '橫屏名牌');
    });

    suite.test('暫代城清單：涵蓋開局表全部城，缺資料的 8 城要列出，資料補上就消失', () => {
        const missing = 'changan,chen,henei,hongnong,hulao,qiao,runan,tongguan';
        assert.equals(missing, placeholderCityIds().sort().join());
        const cities = (parseCityProfileFile(cityProfiles) as { cities: { cityId: string }[] }).cities;
        for (const id of placeholderCityIds()) assert.equals('luoyang', cityProfileOrFirst(cities as never, id)!.cityId, `${id} 暫代洛陽`);
        const without = placeholderCityIds(cities.filter((c) => c.cityId !== 'chengdu'));
        assert.isTrue(without.includes('chengdu'), '主城缺資料也列');
        assert.equals(0, placeholderCityIds([...cities, ...missing.split(',').map((cityId) => ({ cityId }))]).length);
    });

    suite.test('十一州資料併入：通過驗證；主城用自己的資料；特產都是市場有的商品', () => {
        assert.isTrue(parsed.ok);
        assert.equals(53, cities.length, '開局城主表 61 城,司隸 5 城與豫州 3 城草案未提供');
        for (const seat of ['sili', 'yu', 'qing', 'ji', 'you', 'bing', 'liang', 'yi', 'yan', 'xu', 'jing', 'yang', 'jiao']) {
            assert.equals(homeCityId(seat), cityProfileOrFirst(cities, homeCityId(seat))?.cityId);
        }
        const goods = new Set((marketGoods.goods as { id: string }[]).map((g) => g.id));
        for (const c of cities) {
            assert.isTrue(c.specialties.length > 0, `${c.cityId} 沒有特產`);
            for (const id of [...c.specialties, ...(c.rareSpecialty ? [c.rareSpecialty] : [])]) assert.isTrue(goods.has(id), `${c.cityId} ${id}`);
        }
    });

    suite.test('城市資料多了，換城仍只輪洛陽、許昌；自己的城有資料也一樣', () => {
        const seen: (string | null)[] = [];
        let viewed: string | null = null;
        for (let i = 0; i < 3; i++) seen.push(viewed = nextCityHubView(cities, 'jing', viewed));
        assert.equals('luoyang,xuchang,', seen.join());
        assert.equals(null, cityHubCityInput(cities, 'jing', 'ye').city);
    });

    return suite;
}
