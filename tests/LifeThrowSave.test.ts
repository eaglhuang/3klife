/**
 * LifeThrowSave.test.ts — 丟擲與單挑的選填存檔欄位 lifeThrow（PROG-2-12564 段一）
 * 覆蓋：舊檔缺欄位與壞資料當空帳本、存讀來回、過季清掉、跨日只留冷卻紀錄、序列化 4KB 上限、
 * GameSession 存讀（空包不寫、有值才寫）。
 */
import { assert, TestSuite } from './TestRunner';
import { GameSession } from '../assets/scripts/core/managers/GameSession';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { PlayerSaveService, PLAYER_SAVE_KEY } from '../assets/scripts/core/services/PlayerSaveService';
import { SAVE_VERSION_LATEST } from '../assets/scripts/core/storage/SaveVersion';
import {
    LIFE_THROW_SAVE_MAX_BYTES, emptyLifeThrowSave, fitLifeThrowSave, guardLifeThrowSave, isEmptyLifeThrowSave, lifeThrowSaveOf,
    type LifeThrowSave,
} from '../assets/scripts/core/life/throw/LifeThrowSave';
import { emptyLedger } from '../assets/scripts/core/life/throw/LifeThrow';

const silent = { warn: (_m: string): void => undefined };

/** 一個「用滿一天」的存檔：14 次丟擲、12 位不同武將、每季 48 位單挑追蹤、16 位輕傷。id 取實際長度 */
function fullDayFixture(season: number, day: number): LifeThrowSave {
    const save = emptyLifeThrowSave();
    const l = emptyLedger(day, season);
    for (let i = 0; i < 14; i++) {
        const id = `gen_${String(i).padStart(4, '0')}`;
        l.subject[id] = 1 + (i % 3);
        l.pair[`${id}>gen_${String((i + 5) % 14).padStart(4, '0')}`] = 1;
        l.zone[`${id}|hos`] = 1;
        l.eventLast[`hos.duelSerious`] = day * 7 + 6;
        l.eventLast[`ev_${i}`] = day * 7 + (i % 7);
    }
    l.throwsToday = 14;
    l.eventDay['hos.duel'] = 2;
    l.eventSeason['hos.duel'] = 8;
    save.ledger = l;
    save.duelSeason = season;
    for (let i = 0; i < 48; i++) save.duelByGeneral[`gen_d${String(i).padStart(3, '0')}`] = 3;
    for (let i = 0; i < 16; i++) save.lightInjury[`gen_i${String(i).padStart(3, "0")}`] = season + 2;
    return save;
}

export function createLifeThrowSaveSuite(): TestSuite {
    const suite = new TestSuite('LifeThrowSave 丟擲存檔欄位 (PROG-2-12564)');

    suite.test('舊檔缺欄位（undefined／null／非物件）讀回空包，不丟例外', () => {
        for (const raw of [undefined, null, 'x', 3, [], {}]) {
            const s = guardLifeThrowSave(raw, silent);
            assert.isTrue(isEmptyLifeThrowSave(s));
            assert.equals(0, s.ledger.day);
            assert.equals(0, s.ledger.season);
        }
    });

    suite.test('壞資料逐項丟棄：負數、小數、非有限數、超長鍵與非物件項目', () => {
        const warns: string[] = [];
        const raw = {
            ledger: {
                day: 5, season: 2, throwsToday: -4, romanceDay: Number.NaN, duelDay: 1.7,
                subject: { ok: 2, neg: -1, bad: 'x', '': 3 }, pair: {}, zone: {}, eventDay: {}, eventSeason: {},
                eventLast: { ok: 40, nan: Number.NaN }, matchSeason: 0,
            },
            duelByGeneral: { gen_a: 2, gen_b: 0, gen_c: '3', ['k'.repeat(80)]: 1 },
            lightInjury: { gen_x: 4, gen_y: -2 },
            duelSeason: -9,
        };
        const s = guardLifeThrowSave(raw, { warn: (m) => warns.push(m) });
        assert.equals(5, s.ledger.day);
        assert.equals(0, s.ledger.throwsToday);
        assert.equals(0, s.ledger.romanceDay);
        assert.equals(1, s.ledger.duelDay);
        assert.equals(2, s.ledger.subject.ok);
        assert.isTrue(s.ledger.subject.neg === undefined && s.ledger.subject.bad === undefined);
        assert.equals(40, s.ledger.eventLast.ok);
        assert.isTrue(s.ledger.eventLast.nan === undefined);
        assert.equals(JSON.stringify({ gen_a: 2 }), JSON.stringify(s.duelByGeneral));
        assert.equals(JSON.stringify({ gen_x: 4 }), JSON.stringify(s.lightInjury));
        assert.equals(0, s.duelSeason);
        assert.isTrue(warns.length >= 4);
    });

    suite.test('存讀來回：同一份狀態經守衛後不變', () => {
        const save = fullDayFixture(3, 40);
        const raw = JSON.parse(JSON.stringify(save));
        const back = guardLifeThrowSave(raw, silent);
        assert.equals(JSON.stringify(save), JSON.stringify(back));
    });

    suite.test('過季清掉：季計數、季內單挑次數清空；未痊癒的輕傷保留', () => {
        const save = fullDayFixture(3, 40);
        const next = lifeThrowSaveOf(save, 4, 40);
        assert.equals(0, Object.keys(next.ledger.eventSeason).length);
        assert.equals(0, next.ledger.matchSeason);
        assert.equals(0, Object.keys(next.duelByGeneral).length);
        assert.equals(4, next.duelSeason);
        assert.equals(Object.keys(save.lightInjury).length, Object.keys(next.lightInjury).length);
    });

    suite.test('跨日：當日計數歸零，冷卻只留前一天起的紀錄；痊癒的輕傷不寫', () => {
        const save = fullDayFixture(3, 40);
        save.lightInjury['gen_old'] = 3;
        const next = lifeThrowSaveOf(save, 3, 41);
        assert.equals(0, next.ledger.throwsToday);
        assert.equals(0, Object.keys(next.ledger.subject).length);
        assert.equals(save.ledger.eventSeason['hos.duel'], next.ledger.eventSeason['hos.duel']);
        for (const id of Object.keys(next.ledger.eventLast)) assert.isTrue(next.ledger.eventLast[id] >= 40 * 7);
        assert.isTrue(next.lightInjury['gen_old'] === undefined);
    });

    suite.test('序列化上限 4KB：一天用滿、一季滿追蹤的最壞情況不超過上限，且不需截斷', () => {
        const save = fullDayFixture(3, 40);
        const out = lifeThrowSaveOf(save, 3, 40);
        const bytes = JSON.stringify(out).length;
        assert.isTrue(bytes <= LIFE_THROW_SAVE_MAX_BYTES, `size ${bytes}`);
        assert.equals(JSON.stringify(save.duelByGeneral), JSON.stringify(out.duelByGeneral));
    });

    suite.test('超量時 fitLifeThrowSave 先截冷卻紀錄，結果一定在上限內', () => {
        const save = fullDayFixture(3, 40);
        for (let i = 0; i < 400; i++) save.ledger.eventLast[`pad_event_${i}`] = 280 + (i % 7);
        const fit = fitLifeThrowSave(save);
        assert.isTrue(JSON.stringify(fit).length <= LIFE_THROW_SAVE_MAX_BYTES);
        assert.equals(JSON.stringify(save.duelByGeneral), JSON.stringify(fit.duelByGeneral));
    });

    suite.test('GameSession：新局不寫 lifeThrow 欄位；有紀錄才寫，讀回一致', async () => {
        const adapter = new MemoryStorageAdapter();
        const s = new GameSession(41);
        s.setSaveService(new PlayerSaveService(adapter));
        s.startNewGame(41);
        await s.save();
        const raw0 = JSON.parse(JSON.stringify(await adapter.get<unknown>(PLAYER_SAVE_KEY)));
        assert.equals(undefined, raw0.lifeThrow);
        assert.equals(SAVE_VERSION_LATEST, raw0.saveVersion);

        const save = fullDayFixture(0, 0);
        s.commitLifeThrow(save);
        await s.save();
        const raw = JSON.parse(JSON.stringify(await adapter.get<unknown>(PLAYER_SAVE_KEY)));
        assert.isTrue(raw.lifeThrow !== undefined);
        assert.equals(SAVE_VERSION_LATEST, raw.saveVersion);

        const r = new GameSession(41);
        r.setSaveService(new PlayerSaveService(adapter));
        assert.isTrue(await r.load());
        assert.equals(JSON.stringify(s.lifeThrow), JSON.stringify(r.lifeThrow));
    });

    return suite;
}
