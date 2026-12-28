/**
 * 城市升級介面（CityScreenApi）：cityUpgradeCheck 只讀條件、applyCityUpgrade 前後數字與失敗代碼、cityExpView 城名。
 * 規則不改：第一次升級（殘破→小城）只看經驗；大城類型與產業門檻沿用 CityDevelopment 現行規則。
 */
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { LegacyService } from '../assets/scripts/core/services/LegacyService';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import { setPreviewUrlSwitches } from '../assets/scripts/core/systems/PreviewUrl';
import {
    checkCityUpgrade, cityUpgradeCodeOf, cityUpgradeConditionsOf, type CityDevEntry, type CityDevState, type CityItemValuesIn,
} from '../assets/scripts/core/systems/CityDevelopment';
import { OFFICIAL_NUMBERS, officialFitOf, officialPostsOfScale } from '../assets/scripts/core/systems/OfficerPostSuggest';
import { setWorldTableOnForTest } from '../assets/scripts/core/world/CityStartOwners';
import seasonPayroll from '../assets/resources/data/season-payroll.provisional.json';
import type { SeasonPayrollConfig } from '../assets/scripts/core/economy/SeasonPayrollRule';
import { cityUpgradeConfirmText, cityUpgradeGainLines } from '../assets/scripts/ui/city-tribute/CityTributeTableModel';
import { cityZhFallback } from '../assets/scripts/core/world/CityZhNames';
import { assert, TestSuite } from './TestRunner';
import { newGame, nextSeason, withFlag as withFirstYear } from './FirstYearSpringStreet.test';
import { homeCityId } from '../assets/scripts/core/world/CityStartOwners';

async function withFlag<T>(on: boolean, run: () => Promise<T> | T): Promise<T> {
    const g = globalThis as { location?: unknown };
    const was = g.location;
    g.location = { search: on ? '?cityTribute=1' : '' };
    setPreviewUrlSwitches(true);
    try { return await run(); } finally { g.location = was; setPreviewUrlSwitches(false); }
}

function makeSession(adapter: MemoryStorageAdapter): GameSession {
    const session = new GameSession();
    session.setRosterStore(new InMemoryRosterStore([gen('a')]));
    session.setSaveService(new PlayerSaveService(adapter));
    session.setLifecycle(new LegacyService(adapter));
    session.setAutoSave(false);
    return session;
}

function gen(id: string): GeneralConfig {
    return { id, name: id, faction: 'shu', gender: '男', age: 30, hp: 1000, vitality: 100, maxVitality: 100, str: 70, int: 70, lea: 70, pol: 70, cha: 70, luk: 40, generalRank: 3, battleRecord: { wins: 0, losses: 0, draws: 0, merit: 0, kills: 0 } } as unknown as GeneralConfig;
}

/** 直接設定玩家城的城資料（測試用；正式只會經由活動與季結算寫入） */
function setCityDev(s: GameSession, cityId: string, entry: CityDevEntry): void {
    (s as unknown as { _cityDev: CityDevState })._cityDev = { [cityId]: entry };
}

const ITEMS_NONE: CityItemValuesIn = {};

export function createCityUpgradeInterfaceSuite(): TestSuite {
    const suite = new TestSuite('CityUpgradeInterface (城市升級介面)');

    suite.test('新玩家什麼活動都不做：第一年秋天第一戰打完，cityUpgradeCheck 為 ok', () => withFlag(true, () => withFirstYear(true, async () => {
        const s = await newGame();
        await nextSeason(s);
        await nextSeason(s);
        const stageId = s.seasonGateStageId();
        assert.equals('yellow-turban-outskirts', stageId, '秋天的第一戰');
        await s.recordBattle(['zhao-yun'], 'player-win', { stageId });
        const check = s.cityScreen.cityUpgradeCheck(homeCityId(s.playerHallMapSeat));
        assert.equals('ok', check.code, JSON.stringify(check.conditions));
        assert.equals('small', check.nextTier?.id ?? '');
    })));

    suite.test('條件不足：經驗 19／20 逐項列出，代碼 exp，met=false；不改狀態', async () => {
        await withFlag(true, () => {
            const s = makeSession(new MemoryStorageAdapter());
            s.startNewGame(5);
            const api = s.cityScreen;
            const home = s.officerPostCities()[0]?.cityId ?? '';
            setCityDev(s, home, { scale: 'ruined', exp: 19, largeType: null });
            const check = api.cityUpgradeCheck(home);
            assert.equals(false, check.ok, '經驗不足不能升');
            assert.equals('exp', check.code);
            assert.equals(1, check.conditions.length, '第一次升級只列經驗一項');
            assert.equals('exp', check.conditions[0].code);
            assert.equals(19, check.conditions[0].current);
            assert.equals(20, check.conditions[0].required);
            assert.equals(false, check.conditions[0].met);
            assert.equals('ruined', check.currentTier?.id ?? '');
            assert.equals('small', check.nextTier?.id ?? '');
            const r = api.applyCityUpgrade(home);
            assert.equals(false, r.ok, '失敗不升');
            assert.equals('exp', (r as { code?: string }).code ?? '', '失敗代碼 exp');
            assert.equals(19, s.cityScreen.cityExpView(home)?.exp.have ?? -1, '失敗後經驗不變');
        });
    });

    suite.test('剛好達標：經驗 20 → ok、代碼 ok、條件 met=true', async () => {
        await withFlag(true, () => {
            const s = makeSession(new MemoryStorageAdapter());
            s.startNewGame(5);
            const api = s.cityScreen;
            const home = s.officerPostCities()[0]?.cityId ?? '';
            setCityDev(s, home, { scale: 'ruined', exp: 20, largeType: null });
            const check = api.cityUpgradeCheck(home);
            assert.equals(true, check.ok, '剛好達標可以升');
            assert.equals('ok', check.code);
            assert.equals(true, check.conditions[0]?.met ?? false);
            assert.equals(20, check.conditions[0]?.current ?? -1);
        });
    });

    suite.test('已是都城：代碼 max_tier，沒有下一階、沒有條件', async () => {
        await withFlag(true, () => {
            const s = makeSession(new MemoryStorageAdapter());
            s.startNewGame(5);
            const api = s.cityScreen;
            const home = s.officerPostCities()[0]?.cityId ?? '';
            setCityDev(s, home, { scale: 'capital', exp: 0, largeType: 'garrison' });
            const check = api.cityUpgradeCheck(home);
            assert.equals(false, check.ok);
            assert.equals('max_tier', check.code);
            assert.equals(null, check.nextTier);
            assert.equals(0, check.conditions.length);
            assert.equals('capital', check.currentTier?.id ?? '');
            assert.equals(false, api.applyCityUpgrade(home).ok, '都城不能再升');
        });
    });

    suite.test('第一次升級（殘破→小城）只看經驗（對照現行規則：階段 0 的產業與大城門檻皆為 0）', () => {
        const entry: CityDevEntry = { scale: 'ruined', exp: 20, largeType: null };
        assert.equals(1, cityUpgradeConditionsOf(entry, ITEMS_NONE).length, '只有經驗一項');
        assert.equals(true, checkCityUpgrade(entry, ITEMS_NONE).ok, '產業全為 0 仍可升（經驗足夠）');
        assert.equals(false, checkCityUpgrade({ ...entry, exp: 19 }, ITEMS_NONE).ok, '經驗 19 不可升');
    });

    suite.test('升級得到什麼：只回官職格與稱號；確認框寫明人口、金糧不會馬上變多', async () => {
        await withFlag(true, () => {
            const s = makeSession(new MemoryStorageAdapter());
            s.startNewGame(5);
            const home = s.officerPostCities()[0]?.cityId ?? '';
            setCityDev(s, home, { scale: 'ruined', exp: 20, largeType: null });
            const check = s.cityScreen.cityUpgradeCheck(home);
            assert.equals('officers:1>4,title:殘破小鎮>小城', (check.gains ?? []).map((g) => `${g.code}:${g.before}>${g.after}`).join());
            const tr = (_k: string, zh: string, ...a: (string | number)[]) => zh.replace(/\{(\d)\}/g, (_m, i) => String(a[Number(i)]));
            const view = s.cityScreen.cityExpView(home)!;
            assert.equals('升級得到：官職格 1→4|稱號：殘破小鎮→小城|人口、金糧不會馬上變多', cityUpgradeGainLines(view, tr).join('|'));
            assert.isTrue(cityUpgradeConfirmText(view, undefined, tr).includes('人口、金糧不會馬上變多'));
        });
    });

    suite.test('非玩家的城：代碼 not_player_city；升級也拒絕', async () => {
        await withFlag(true, () => {
            const s = makeSession(new MemoryStorageAdapter());
            s.startNewGame(5);
            const api = s.cityScreen;
            const check = api.cityUpgradeCheck('not_my_city');
            assert.equals('not_player_city', check.code);
            assert.equals(false, check.ok);
            assert.equals(0, check.conditions.length);
            const r = api.applyCityUpgrade('not_my_city');
            assert.equals('not_player_city', (r as { code?: string }).code ?? '');
        });
    });

    suite.test('旗標關：代碼 flag_off，查詢與升級都拒絕', async () => {
        await withFlag(false, () => {
            const s = makeSession(new MemoryStorageAdapter());
            s.startNewGame(5);
            const api = s.cityScreen;
            const check = api.cityUpgradeCheck('x');
            assert.equals('flag_off', check.code);
            assert.equals(false, check.ok);
            assert.equals(null, check.currentTier);
            const r = api.applyCityUpgrade('x');
            assert.equals('flag_off', (r as { code?: string }).code ?? '');
        });
    });

    suite.test('中城升大城沒選類型：代碼 large_type_not_chosen；選了類型才列產業條件', async () => {
        await withFlag(true, () => {
            const s = makeSession(new MemoryStorageAdapter());
            s.startNewGame(5);
            const api = s.cityScreen;
            const home = s.officerPostCities()[0]?.cityId ?? '';
            setCityDev(s, home, { scale: 'middle', exp: 700, largeType: null });
            const none = api.cityUpgradeCheck(home);
            assert.equals('large_type_not_chosen', none.code);
            assert.equals(false, none.ok);
            assert.equals(true, none.conditions.some((c) => c.code === 'large_type' && c.met === false), '列出未選類型');
            assert.equals(true, none.conditions.some((c) => c.code === 'exp' && c.met === true), '經驗條件仍逐項列出');
            const picked = api.cityUpgradeCheck(home, 'commerce');
            assert.equals(true, picked.conditions.some((c) => c.code === 'commerce'), '選了商業：列出商業產業');
        });
    });

    suite.test('大城升都城：主產業與次產業各一項；不足的代碼經 cityUpgradeCodeOf 對到 item', () => {
        const entry: CityDevEntry = { scale: 'large', exp: 1400, largeType: 'commerce' };
        const items: CityItemValuesIn = { commerce: 80, catering: 59 };
        const conds = cityUpgradeConditionsOf(entry, items);
        assert.equals(3, conds.length, '經驗＋主產業＋次產業');
        assert.equals('catering', conds[2].code);
        assert.equals(false, conds[2].met, '次產業 59 < 60');
        const r = checkCityUpgrade(entry, items);
        assert.equals(false, r.ok);
        assert.equals('item', cityUpgradeCodeOf(r.ok ? '' : r.reason));
    });

    suite.test('升級前後數字與查詢畫面一致；新增項目列出官職數；城名來自 CityZhNames', async () => {
        await withFlag(true, () => {
            const s = makeSession(new MemoryStorageAdapter());
            s.startNewGame(5);
            const api = s.cityScreen;
            const home = s.officerPostCities()[0]?.cityId ?? '';
            setCityDev(s, home, { scale: 'ruined', exp: 30, largeType: null });
            const view = api.cityExpView(home);
            assert.equals(cityZhFallback(home), view?.cityName ?? '', '城名走 CityZhNames');
            assert.equals(0, view?.lastSeason.length ?? -1, 'lastSeason 尚無來源，回空陣列');
            const r = api.applyCityUpgrade(home);
            assert.equals(true, r.ok);
            if (!r.ok || !r.success || !r.before || !r.after || !r.added) throw new Error('成功結果缺欄位');
            assert.equals('ruined', r.before.tier);
            assert.equals('small', r.after.tier);
            assert.equals(view?.currentTier.id ?? '', r.before.tier, '升級前階段＝查詢畫面現階段');
            assert.equals(api.cityExpView(home)?.currentTier.id ?? '', r.after.tier, '升級後階段＝查詢畫面新階段');
            const from = view?.gains.find((g) => g.id === 'officers');
            assert.equals(Number(from?.from ?? -1), r.before.postCount, '升級前官職數＝畫面 from');
            assert.equals(Number(from?.to ?? -1), r.after.postCount, '升級後官職數＝畫面 to');
            assert.equals(true, r.added.some((a) => a.code === 'officers' && a.before === from?.from && a.after === from?.to), '新增項目含官職數');
            assert.equals(r.before.population, r.after.population, '升級不改人口（既有計算）');
            assert.equals(r.before.goldPerSeason, r.after.goldPerSeason, '本季金不因升級改變（既有計算不讀 devScale）');
            assert.equals(r.before.grainPerSeason, r.after.grainPerSeason, '本季糧不因升級改變（既有計算不讀 devScale）');
            const snap = JSON.stringify((s as unknown as { _cityDev: CityDevState })._cityDev);
            api.cityUpgradeCheck(home);
            assert.equals(snap, JSON.stringify((s as unknown as { _cityDev: CityDevState })._cityDev), '查詢不改狀態');
            assert.equals('small', api.cityUpgradeCheck(home).currentTier?.id ?? '', '升級後查詢看到新階段');
        });
    });

    suite.test('費用：目前不收費，升級結果沒有費用欄位；失敗不改任何狀態', async () => {
        await withFlag(true, () => {
            const s = makeSession(new MemoryStorageAdapter());
            s.startNewGame(5);
            const home = s.officerPostCities()[0]?.cityId ?? '';
            setCityDev(s, home, { scale: 'ruined', exp: 5, largeType: null });
            const before = JSON.stringify((s as unknown as { _cityDev: CityDevState })._cityDev);
            const r = s.cityScreen.applyCityUpgrade(home);
            assert.equals(false, r.ok);
            assert.equals(before, JSON.stringify((s as unknown as { _cityDev: CityDevState })._cityDev), '失敗不寫入');
            assert.equals(false, Object.prototype.hasOwnProperty.call(r, 'cost'), '沒有 cost 欄位');
        });
    });

    suite.test('升級條件的產業值與城況同一份（含任官累積的成長）：城況達標就能升', async () => {
        await withFlag(true, () => {
            const s = makeSession(new MemoryStorageAdapter());
            s.startNewGame(5);
            const api = s.cityScreen;
            const home = s.officerPostCities()[0]?.cityId ?? '';
            setCityDev(s, home, { scale: 'middle', exp: 700, largeType: null });
            const extra = s as unknown as { _saveExtra: { cityExtra?: Record<string, { growth?: number[] }> } };
            extra._saveExtra = { ...extra._saveExtra, cityExtra: { [home]: { growth: new Array(10).fill(1000) } } };
            const shown = api.cityStatusView(home)?.items.find((i) => i.id === 'commerce')?.value ?? -1;
            assert.isTrue(shown >= 60, `城況商業 ${shown} 已達商業大城門檻`);
            const row = api.cityUpgradeCheck(home, 'commerce').conditions.find((c) => c.code === 'commerce');
            assert.equals(shown, Math.min(100, Math.round(row?.current ?? -1)), '升級條件現值＝城況數值');
            const option = api.cityExpView(home)?.largeTypeOptions.find((o) => o.id === 'commerce');
            assert.equals(true, option?.selectable ?? false, '經驗頁類型可選');
            assert.equals(true, api.applyCityUpgrade(home, 'commerce').ok, '升得上去');
        });
    });

    suite.test('空的新官職格（開關）：同一太守升級前後對照；關閉時照舊下降，開啟時年收入與季末金都不低於升級前', async () => {
        const numbers = OFFICIAL_NUMBERS as unknown as { keepUpgradeIncome: boolean };
        assert.equals(true, numbers.keepUpgradeIncome, '資料預設開（2026-12-29 裁定）');
        numbers.keepUpgradeIncome = false;
        /** 同一太守（殘破小鎮唯一官職），upgrade 決定是否升小城；回傳年收入與季末上繳金 */
        const run = async (upgrade: boolean) => {
            const s = makeSession(new MemoryStorageAdapter());
            s.startNewGame(5);
            const home = s.officerPostCities()[0]?.cityId ?? '';
            setCityDev(s, home, { scale: 'ruined', exp: 30, largeType: null });
            const post = officialPostsOfScale('ruined')[0];
            assert.isTrue(officialFitOf(post, gen('a') as unknown as Record<'str' | 'int' | 'lea' | 'pol' | 'cha', number>) > 0, '太守有加成');
            assert.isTrue(s.setOfficerAppointment(home, post.id, 'a').ok, '任命太守');
            if (upgrade) assert.isTrue(s.applyCityUpgrade(home).ok, '升小城');
            const income = s.officerCityIncome(home)!.after;
            const report = (await s.settleSeasonPayroll(seasonPayroll as unknown as SeasonPayrollConfig))!;
            return { gold: income.gold, grain: income.grain, season: report.cityTribute?.gold ?? -1 };
        };
        setWorldTableOnForTest(true);
        try {
            await withFlag(true, async () => {
                const offBefore = await run(false);
                const offAfter = await run(true);
                assert.isTrue(offBefore.season > 0, '有季末上繳');
                assert.isTrue(offAfter.gold < offBefore.gold || offAfter.grain < offBefore.grain, '關閉：照舊（空格拉低平均）');
                numbers.keepUpgradeIncome = true;
                const onBefore = await run(false);
                const onAfter = await run(true);
                assert.equals(JSON.stringify(offBefore), JSON.stringify(onBefore), '沒升級的城開關前後相同');
                assert.isTrue(onAfter.gold >= onBefore.gold && onAfter.grain >= onBefore.grain, `開啟：年收入不降 ${JSON.stringify([onBefore, onAfter])}`);
                assert.isTrue(onAfter.season >= onBefore.season, `開啟：季末金不降 ${onBefore.season}→${onAfter.season}`);
                console.log('[empty-slot]', JSON.stringify({ offBefore, offAfter, onBefore, onAfter }));
            });
        } finally { numbers.keepUpgradeIncome = true; setWorldTableOnForTest(null); }
    });

    return suite;
}
