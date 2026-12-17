/**
 * GeneralSalary — 季末府庫發薪與欠薪（RET-10 → PROG-2-10651，府庫黃金＋軍糧）。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { normalizeSalaryLedger, salaryOfRank } from '../assets/scripts/core/systems/GeneralSalary';
import { seatIncomeNote } from '../assets/scripts/core/systems/SeatSpecialtyBonus';
import {
    formatSeasonPayrollNotices,
    parseSeasonPayrollConfig,
    settleSeasonPayroll,
    startingTreasuryGold,
    WALLET_FOOD_TO_GRAIN_RATE,
    type PayrollPerson,
    type SeasonPayrollConfig,
} from '../assets/scripts/core/economy/SeasonPayrollRule';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';

const never = (): number => 1;
const always = (): number => 0;

const BASE: SeasonPayrollConfig = {
    unpaidLoyaltyPenalty: 2,
    reliefGiftLoyalty: 3,
    grainPerRank: 4,
    commerceTaxPercent: 110,
    startingSeasons: 4,
    departLoyaltyThreshold: 20,
    departChancePercent: 30,
};

function person(id: string, rank: number, over: Partial<PayrollPerson> = {}): PayrollPerson {
    return { id, name: id, rank, canDesert: true, isGacha: false, loyalty: 50, arrears: 0, warned: false, ...over };
}

function general(id: string, rank: number): GeneralConfig {
    return { id, name: id, generalRank: rank, age: 30, str: 50, int: 50, lea: 50, pol: 50, cha: 50, luk: 50 } as unknown as GeneralConfig;
}

function sessionWith(generals: GeneralConfig[]): GameSession {
    const session = new GameSession();
    session.setRosterStore(new InMemoryRosterStore(generals));
    return session;
}

function readProvisionalConfig(): SeasonPayrollConfig | null {
    const file = path.resolve(__dirname, '../assets/resources/data/season-payroll.provisional.json');
    return parseSeasonPayrollConfig(JSON.parse(fs.readFileSync(file, 'utf8')));
}

export function createGeneralSalarySuite(): TestSuite {
    const suite = new TestSuite('GeneralSalary (季末府庫發薪與欠薪 RET-10 / PROG-2-10651)');

    suite.test('薪資＝階級 × 50，壞值視為 0；帳本正規化保留警告名單', () => {
        assert.equals(0, salaryOfRank(0));
        assert.equals(250, salaryOfRank(5));
        assert.equals(0, salaryOfRank(Number.NaN));
        assert.equals(undefined, normalizeSalaryLedger(undefined).warned?.[0]);
        assert.equals(null, normalizeSalaryLedger(undefined).lastSettledSeason);
        assert.equals(1, normalizeSalaryLedger({ arrears: { a: 1 }, warned: ['a', 3] }).warned!.length);
    });

    suite.test('provisional 參數檔可讀；缺欄位、非整數或超出範圍明確失敗', () => {
        assert.equals(true, readProvisionalConfig() !== null);
        assert.equals(null, parseSeasonPayrollConfig({ ...BASE, grainPerRank: undefined }));
        assert.equals(null, parseSeasonPayrollConfig({ ...BASE, departChancePercent: 101 }));
        assert.equals(null, parseSeasonPayrollConfig({ ...BASE, startingSeasons: 1.5 }));
        assert.equals(null, parseSeasonPayrollConfig(undefined));
    });

    suite.test('開局府庫＝startingSeasons 季黃金薪水；商業稅＝黃金薪水 × 110%（外部注入）', () => {
        const people = [person('a', 2), person('b', 1)];
        assert.equals(600, startingTreasuryGold(people, BASE));
        const result = settleSeasonPayroll({
            eventId: 'T-1', season: 1, timestamp: 1, economy: { treasury: { gold: 0, grain: 0 }, personalGold: {} },
            food: 300, people, config: BASE, rollOf: never,
        });
        assert.equals(165, result.taxGold);
        assert.equals(150, result.paidGold);
        assert.equals(12, result.paidGrain);
        assert.equals(15, result.economy.treasury.gold);
        assert.equals(288, result.food);
        assert.equals(0, result.unpaid.length);
        assert.equals(WALLET_FOOD_TO_GRAIN_RATE, 10);
    });

    suite.test('府庫黃金不足：欠薪扣忠誠，忠誠高於門檻不警告不下野', () => {
        const result = settleSeasonPayroll({
            eventId: 'T-2', season: 3, timestamp: 1, economy: { treasury: { gold: 0, grain: 0 }, personalGold: {} },
            food: 300, people: [person('a', 1, { loyalty: 40 })], config: { ...BASE, commerceTaxPercent: 0 }, rollOf: always,
        });
        assert.equals('gold-short', result.unpaid[0].reason);
        assert.equals(-2, result.loyaltyDeltas[0].delta);
        assert.equals(0, result.warned.length);
        assert.equals(0, result.departed.length);
        assert.equals(1, result.arrears.a);
    });

    suite.test('忠誠 ≤ 門檻且欠薪：第一季只警告，下一季才依機率下野', () => {
        const cfg = { ...BASE, commerceTaxPercent: 0 };
        const econ = { treasury: { gold: 0, grain: 0 }, personalGold: {} };
        const first = settleSeasonPayroll({ eventId: 'T-3a', season: 5, timestamp: 1, economy: econ, food: 300, people: [person('a', 1, { loyalty: 20 })], config: cfg, rollOf: () => 0 });
        assert.equals(0, first.departed.length);
        assert.equals(1, first.warned.length);
        assert.equals(true, first.warnedNow.includes('a'));
        const stay = settleSeasonPayroll({ eventId: 'T-3b', season: 6, timestamp: 1, economy: econ, food: 300, people: [person('a', 1, { loyalty: 18, arrears: 1, warned: true })], config: cfg, rollOf: () => 0.31 });
        assert.equals(0, stay.departed.length);
        assert.equals(2, stay.arrears.a);
        const leave = settleSeasonPayroll({ eventId: 'T-3c', season: 6, timestamp: 1, economy: econ, food: 300, people: [person('a', 1, { loyalty: 18, arrears: 1, warned: true })], config: cfg, rollOf: () => 0.29 });
        assert.equals('a', leave.departed[0]);
        assert.equals(undefined, leave.arrears.a);
    });

    suite.test('補發後連續欠薪與警告歸零；轉蛋名將與主將（canDesert=false）不下野', () => {
        const cfg = { ...BASE, commerceTaxPercent: 0 };
        const rich = { treasury: { gold: 500, grain: 0 }, personalGold: {} };
        const paid = settleSeasonPayroll({ eventId: 'T-4', season: 7, timestamp: 1, economy: rich, food: 300, people: [person('a', 1, { arrears: 3, warned: true, loyalty: 10 })], config: cfg, rollOf: always });
        assert.equals(0, paid.unpaid.length);
        assert.equals(undefined, paid.arrears.a);
        assert.equals(0, paid.warnedNow.length);
        const locked = settleSeasonPayroll({ eventId: 'T-5', season: 8, timestamp: 1, economy: { treasury: { gold: 0, grain: 0 }, personalGold: {} }, food: 300, people: [person('g', 1, { canDesert: false, isGacha: true, loyalty: 5, arrears: 4, warned: true })], config: cfg, rollOf: always });
        assert.equals(0, locked.departed.length);
        assert.equals(5, locked.arrears.g);
    });

    suite.test('糧草不足同樣欠薪（軍糧為唯一糧草帳，不另開糧草帳）', () => {
        const result = settleSeasonPayroll({
            eventId: 'T-6', season: 2, timestamp: 1, economy: { treasury: { gold: 999, grain: 0 }, personalGold: {} },
            food: 3, people: [person('a', 1)], config: { ...BASE, commerceTaxPercent: 0 }, rollOf: never,
        });
        assert.equals('grain-short', result.unpaid[0].reason);
        assert.equals(3, result.food);
        assert.equals(999, result.economy.treasury.gold);
    });

    suite.test('根據地特產加成：荊州開局糧產比無加成多；有金幣加成的州商業稅也多', async () => {
        const cfg = readProvisionalConfig()!;
        const jing = sessionWith([general('a', 2)]);
        jing.setPlayerOriginId('healer'); // 荊州
        const none = sessionWith([general('a', 2)]);
        none.setPlayerOriginId('actor'); // 徐州：無糧產加成
        const rJing = await jing.settleSeasonPayroll(cfg);
        const rNone = await none.settleSeasonPayroll(cfg);
        assert.isTrue(rJing!.foodLeft > rNone!.foodLeft, `荊州 ${rJing!.foodLeft} 應多於 ${rNone!.foodLeft}`);
        const yi = sessionWith([general('a', 2)]);
        yi.setPlayerOriginId('carpenter'); // 益州：蜀錦帶金幣加成
        const rYi = await yi.settleSeasonPayroll(cfg);
        assert.isTrue(rYi!.taxGold > rJing!.taxGold, '益州商業稅應多於荊州');
    });

    suite.test('季報提示：荊州開局報告帶 seatBonusNote，文字走 SEATBONUS 四語系；無加成不給', async () => {
        const cfg = readProvisionalConfig()!;
        const jing = sessionWith([general('a', 2)]);
        const report = await jing.settleSeasonPayroll(cfg);
        assert.equals(10, report!.seatBonusNote!.foodPercent);
        assert.equals(0, report!.seatBonusNote!.goldPercent);
        const langs = ['zh-TW', 'zh-CN', 'en', 'ja'];
        const expectLine: Record<string, string> = { 'zh-TW': '荊州沃土，糧收多 10%', 'zh-CN': '荆州沃土，粮收多 10%', en: 'Jing fertile land: grain +10%', ja: '荊州の沃土、糧収 +10%' };
        for (const lang of langs) {
            const parts = JSON.parse(fs.readFileSync(path.resolve(__dirname, `../assets/resources/i18n/parts/SEATBONUS.${lang}.json`), 'utf8')) as Record<string, string>;
            const t = (key: string, ...args: string[]): string => (parts[key] ?? key).replace(/\{(\d)\}/g, (_m, i) => args[Number(i)] ?? '');
            const lines = formatSeasonPayrollNotices(report!, 2, t);
            assert.isTrue(lines.includes(expectLine[lang]), `${lang} 缺提示行：${expectLine[lang]}`);
        }
        assert.equals(null, seatIncomeNote('nowhere'));
    });

    suite.test('季報：府庫存金一行後面接「和你身上的金分開」；新字串還沒進語系時退回舊句，不顯示鍵名', async () => {
        const report = await sessionWith([general('a', 2)]).settleSeasonPayroll(readProvisionalConfig()!);
        const withNew = formatSeasonPayrollNotices(report!, 2, (key, ...args) => ({ 'ui.payroll.treasury': `府庫存金 ${args[0]}`, 'ui.payroll.apart': '分開' } as Record<string, string>)[key] ?? key);
        const i = withNew.findIndex((l) => l.startsWith('府庫存金'));
        assert.isTrue(i >= 0 && withNew[i + 1] === '分開');
        const withOld = formatSeasonPayrollNotices(report!, 2, (key) => (key === 'ui.payroll.balance' ? '舊句' : key));
        assert.isTrue(withOld.includes('舊句'));
        assert.isFalse(withOld.includes('ui.payroll.treasury') || withOld.includes('ui.payroll.apart'));
    });

    suite.test('GameSession：轉蛋金不動；府庫首次建立後發薪，結果寫回府庫與軍糧', async () => {
        const session = sessionWith([general('a', 2), general('b', 1)]);
        const cfg = readProvisionalConfig()!;
        const report = await session.settleSeasonPayroll(cfg);
        // 商業稅 105%（PROG-2-11177）：floor(150 × 105%) = 157；府庫 600 + 157 − 150 = 607
        assert.equals(157, report!.taxGold);
        assert.equals(607, report!.treasuryGold);
        // 季末軍糧：300 + 季節收成（剛結束的季為冬，10 × 預設根據地荊州糧產 1.10 = 11）− 薪糧 12 = 299
        assert.equals(299, report!.foodLeft);
        assert.equals(0, report!.unpaid.length);
        assert.equals(null, await session.settleSeasonPayroll(cfg));
    });

    suite.test('GameSession：舊存檔（無 economy 鍵）第一次發薪補足府庫，之後只用存檔值', async () => {
        const adapter = new MemoryStorageAdapter();
        const cfg = readProvisionalConfig()!;
        const old = sessionWith([general('a', 2), general('b', 1)]);
        old.setSaveService(new PlayerSaveService(adapter));
        await old.save();
        const migrated = sessionWith([general('a', 2), general('b', 1)]);
        migrated.setSaveService(new PlayerSaveService(adapter));
        await migrated.load();
        const first = await migrated.settleSeasonPayroll(cfg);
        assert.equals(607, first!.treasuryGold);
        await migrated.save();
        const reloaded = sessionWith([general('a', 2), general('b', 1)]);
        reloaded.setSaveService(new PlayerSaveService(adapter));
        await reloaded.load();
        await reloaded.advanceSeason();
        const second = await reloaded.settleSeasonPayroll(cfg);
        assert.equals(614, second!.treasuryGold); // 607 + 157 − 150（第二季）
    });

    suite.test('GameSession：府庫不足連續欠薪，警告後下野；轉蛋名將與主將留下', async () => {
        const session = sessionWith([general('lead', 1), general('hero', 1), general('free', 1)]);
        session.enrollGenerals([general('gacha', 1)], { fromGacha: true });
        await session.setLeadGeneral('lead');
        const cfg: SeasonPayrollConfig = { ...BASE, grainPerRank: 1000, commerceTaxPercent: 0, departLoyaltyThreshold: 50, departChancePercent: 100 };
        const first = await session.settleSeasonPayroll(cfg);
        assert.equals(4, first!.unpaid.filter((u) => u.reason === 'grain-short').length);
        assert.equals(2, first!.warnedNames.length);
        await session.advanceSeason();
        const second = await session.settleSeasonPayroll(cfg);
        assert.equals(2, second!.departedNames.length);
        const ids = session.roster.map((g) => g.id);
        assert.equals(true, ids.includes('lead'));
        assert.equals(true, ids.includes('gacha'));
        assert.equals(false, ids.includes('hero'));
        assert.equals(false, ids.includes('free'));
        assert.equals(100, session.tallyLoyalty.gacha.loyalty);
    });

    suite.test('存讀檔保留連續欠薪季數與警告名單', async () => {
        const adapter = new MemoryStorageAdapter();
        const session = sessionWith([general('a', 1)]);
        session.setSaveService(new PlayerSaveService(adapter));
        await session.settleSeasonPayroll({ ...readProvisionalConfig()!, grainPerRank: 1000, commerceTaxPercent: 0 });
        await session.save();
        const restored = sessionWith([general('a', 1)]);
        restored.setSaveService(new PlayerSaveService(adapter));
        await restored.load();
        assert.equals(1, restored.salaryArrearsOf('a'));
    });

    return suite;
}
