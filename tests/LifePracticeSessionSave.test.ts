/**
 * LifePracticeSessionSave.test.ts — 街上一起練狀態的存檔來回（PROG-2-12271）
 * 覆蓋：空值不入檔、舊存檔缺欄位讀回預設、來回還原、每日上限與冷卻跨存檔保留、新局重置。
 */
import { assert, TestSuite } from './TestRunner';
import { GameSession } from '../assets/scripts/core/managers/GameSession';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { PlayerSaveService, PLAYER_SAVE_KEY } from '../assets/scripts/core/services/PlayerSaveService';
import { listSkillEntries } from '../assets/scripts/core/life/skillplay/SkillEntryMap';
import {
    STREET_PRACTICE_DATA, emptyPracticeJoinState, isEmptyPracticeJoinState, joinPractice,
} from '../assets/scripts/core/life/LifeStreetPractice';
import type { StreetPracticeData } from '../assets/scripts/core/life/LifeStreetPractice';

function sessionOn(adapter: MemoryStorageAdapter, seed: number): GameSession {
    const s = new GameSession(seed);
    s.setSaveService(new PlayerSaveService(adapter));
    return s;
}

const ENTRIES = listSkillEntries();
const open = ENTRIES.find((e) => e.spotStatus === 'open' && e.unlock.minSeason <= 1)!;
const ALWAYS: StreetPracticeData = { ...STREET_PRACTICE_DATA, chanceByPeriod: { morning: 1, noon: 1, afternoon: 1, evening: 1, night: 1 } };
const gProf = { skills: { [open.skillId]: 2 }, hobby: [] as string[] };
const ctx = (dayKey: number, hourSlot: number) => ({ time: { dayKey, hourSlot, seasonIndex: 1 }, generalProfile: gProf, entryMap: ENTRIES, data: ALWAYS });
const capData: StreetPracticeData = { ...ALWAYS, join: { ...ALWAYS.join, seasonCapPerGeneral: 6 } };

export function createLifePracticeSessionSaveSuite(): TestSuite {
    const suite = new TestSuite('LifePracticeSessionSave 一起練存檔來回 (PROG-2-12271)');

    suite.test('新局為空狀態，存檔不寫 lifePractice 欄位', async () => {
        const adapter = new MemoryStorageAdapter();
        const s = sessionOn(adapter, 11);
        s.startNewGame(11);
        assert.isTrue(isEmptyPracticeJoinState(s.lifePracticeState));
        await s.save();
        const raw = JSON.parse(JSON.stringify(await adapter.get<unknown>(PLAYER_SAVE_KEY)));
        assert.equals(undefined, raw.lifePractice);
    });

    suite.test('舊存檔缺欄位讀回空狀態（含先前有值再讀無欄位存檔會被重置）', async () => {
        const adapter = new MemoryStorageAdapter();
        const s = sessionOn(adapter, 12);
        s.startNewGame(12);
        await s.save();
        const r = sessionOn(adapter, 12);
        r.setLifePracticeState(joinPractice(emptyPracticeJoinState(), { skills: {} }, 'g1', open.skillId, ctx(1, 3)).state);
        assert.isTrue(await r.load());
        assert.isTrue(isEmptyPracticeJoinState(r.lifePracticeState));
    });

    suite.test('來回還原：存檔後讀回與原狀態相同', async () => {
        const adapter = new MemoryStorageAdapter();
        const s = sessionOn(adapter, 13);
        s.startNewGame(13);
        const r1 = joinPractice(s.lifePracticeState, { skills: {} }, 'g1', open.skillId, ctx(4, 3));
        assert.isTrue(r1.ok);
        s.setLifePracticeState(r1.state);
        await s.save();
        const raw = JSON.parse(JSON.stringify(await adapter.get<unknown>(PLAYER_SAVE_KEY)));
        assert.isTrue(raw.lifePractice !== undefined);
        const r = sessionOn(adapter, 13);
        assert.isTrue(await r.load());
        assert.equals(JSON.stringify(r1.state), JSON.stringify(r.lifePracticeState));
    });

    suite.test('冷卻與每季上限跨存檔保留', async () => {
        const adapter = new MemoryStorageAdapter();
        const capCtx = (dayKey: number, hourSlot: number, seasonIndex = 1) => ({ ...ctx(dayKey, hourSlot), time: { dayKey, hourSlot, seasonIndex }, data: capData });
        const s = sessionOn(adapter, 14);
        s.startNewGame(14);
        const first = joinPractice(s.lifePracticeState, { skills: {} }, 'g1', open.skillId, capCtx(2, 3));
        s.setLifePracticeState(first.state);
        await s.save();
        const r = sessionOn(adapter, 14);
        await r.load();
        const again = joinPractice(r.lifePracticeState, { skills: {} }, 'g1', open.skillId, capCtx(2, 3));
        assert.equals('cooldown', again.reason);
        // 把本季友誼練滿，存讀後仍為上限
        let cur = r.lifePracticeState;
        for (let slot = 3 + ALWAYS.join.cooldownSlots; slot <= 7; slot += ALWAYS.join.cooldownSlots) cur = joinPractice(cur, { skills: {} }, 'g1', open.skillId, capCtx(2, slot)).state;
        assert.equals(capData.join.seasonCapPerGeneral, cur.friendToday['g1']);
        r.setLifePracticeState(cur);
        await r.save();
        const r2 = sessionOn(adapter, 14);
        await r2.load();
        assert.equals(capData.join.seasonCapPerGeneral, r2.lifePracticeState.friendToday['g1']);
        const nextDay = joinPractice(r2.lifePracticeState, { skills: {} }, 'g1', open.skillId, capCtx(3, 3));
        assert.equals(0, nextDay.friendshipDelta);
        const nextSeason = joinPractice(r2.lifePracticeState, { skills: {} }, 'g1', open.skillId, capCtx(3, 3, 2));
        assert.equals(ALWAYS.join.friendBase, nextSeason.friendshipDelta);
    });

    suite.test('舊存檔缺 seasonIndex 欄位：讀回不掉、視為新季（好感重算）', async () => {
        const adapter = new MemoryStorageAdapter();
        const s = sessionOn(adapter, 17);
        s.startNewGame(17);
        const r1 = joinPractice(s.lifePracticeState, { skills: {} }, 'g1', open.skillId, ctx(5, 3));
        s.setLifePracticeState(r1.state);
        await s.save();
        // 模擬舊版存檔：一起練欄位沒有 seasonIndex
        const raw = JSON.parse(JSON.stringify(await adapter.get<Record<string, unknown>>(PLAYER_SAVE_KEY)));
        assert.isTrue(raw.lifePractice !== undefined);
        delete (raw.lifePractice as Record<string, unknown>).seasonIndex;
        await adapter.set(PLAYER_SAVE_KEY, raw);
        const old = sessionOn(adapter, 17);
        assert.isTrue(await old.load());
        assert.equals(0, old.lifePracticeState.seasonIndex);
        assert.equals(r1.state.friendToday['g1'], old.lifePracticeState.friendToday['g1']);
        const next = joinPractice(old.lifePracticeState, { skills: {} }, 'g1', open.skillId, ctx(6, 3));
        assert.equals(ALWAYS.join.friendBase, next.friendshipDelta);
        assert.equals(1, next.state.seasonIndex);
    });

    suite.test('新開一局會清掉一起練狀態', () => {
        const s = sessionOn(new MemoryStorageAdapter(), 15);
        s.startNewGame(15);
        s.setLifePracticeState(joinPractice(emptyPracticeJoinState(), { skills: {} }, 'g1', open.skillId, ctx(1, 3)).state);
        assert.isFalse(isEmptyPracticeJoinState(s.lifePracticeState));
        s.startNewGame(16);
        assert.isTrue(isEmptyPracticeJoinState(s.lifePracticeState));
    });

    return suite;
}
