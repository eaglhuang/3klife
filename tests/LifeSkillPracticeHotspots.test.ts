/**
 * LifeSkillPracticeHotspots.test.ts — 練習熱區資料與 i18n 鍵一致性（PROG-2-10555）
 * 覆蓋：每個熱區的 game 必為已實作的練習、sceneId 非空、座標落在 0～1、labelKey 與面板用到的鍵在四語系都存在。
 * 目的：避免再出現「標題顯示 life.practice.undefined」「熱區技能對應錯」這類只能靠實拍才發現的問題。
 * 另含練習結算存檔（PROG-2-10716）：正常入帳、存檔被拒回滾、恢復後重試只入帳一次，
 * 以及交錯寫入（A/B 寫檔先後與成敗組合）下只留確認過的進度。
 */
import { TestSuite, assert } from './TestRunner';
import { GAME_SESSION_EVENTS, GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import type { SessionSaveService } from '../assets/scripts/core/api/localserver/ApiSaveGateway';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { createLocalApi } from '../assets/scripts/core/api/localserver/createLocalApi';
import { ApiSaveGateway } from '../assets/scripts/core/api/localserver/ApiSaveGateway';
import { PlayerSaveService, type PlayerSaveSnapshot } from '../assets/scripts/core/services/PlayerSaveService';
import type { PracticeResult } from '../assets/scripts/core/life/LifeSkillPracticeEngine';
import hotspotsJson from '../assets/resources/data/life-practice-hotspots.json';
import zhTW from '../assets/resources/i18n/zh-TW.json';
import zhCN from '../assets/resources/i18n/zh-CN.json';
import en from '../assets/resources/i18n/en.json';
import ja from '../assets/resources/i18n/ja.json';

const IMPLEMENTED_GAMES = ['smithing', 'fishing', 'cooking', 'medicine', 'calligraphy'];
const PANEL_KEYS = [
    'life.practice.title', 'life.practice.close',
    'life.practice.smithing.name', 'life.practice.smithing.hint', 'life.practice.smithing.strike',
    'life.practice.fishing.name', 'life.practice.fishing.hint', 'life.practice.fishing.hold',
    'life.practice.result.success', 'life.practice.result.draw', 'life.practice.result.fail',
    'life.practice.result.exp', 'life.practice.result.level', 'life.practice.result.levelUp',
    'life.practice.result.capped', 'life.practice.result.noSave', 'life.practice.result.retry',
    'life.practice.quota.left', 'life.practice.quota.exhausted',
    'life.practice.noPerson',
];
const LOCALES: Record<string, Record<string, string>> = {
    'zh-TW': zhTW as Record<string, string>,
    'zh-CN': zhCN as Record<string, string>,
    en: en as Record<string, string>,
    ja: ja as Record<string, string>,
};

const PRACTICE_GEN = 'practice-gen-a';
const PRACTICE_SKILL = 'smithing';
const WIN: PracticeResult = { game: 'smithing', outcome: 'success', bonusRatio: 1, exp: 24 };

/** 可切換拒寫的存檔服務：failing=true 時 save 直接拒絕，模擬寫檔失敗。 */
class FlakySaveService implements SessionSaveService {
    public failing = false;
    private readonly inner: PlayerSaveService;
    constructor(adapter: MemoryStorageAdapter) { this.inner = new PlayerSaveService(adapter); }
    async save(snapshot: PlayerSaveSnapshot): Promise<void> {
        if (this.failing) throw new Error('write rejected');
        await this.inner.save(snapshot);
    }
    load(): Promise<PlayerSaveSnapshot | null> { return this.inner.load(); }
    lastLoadRecoveredFromBackup(): boolean { return this.inner.lastLoadRecoveredFromBackup(); }
}

/** 本機 API 用的存檔後端：沿用 PlayerSaveService（含 loadRev），failing=true 時寫入被拒（整合測試用）。 */
class FlakyPlayerStore extends PlayerSaveService {
    public failing = false;
    async save(snapshot: PlayerSaveSnapshot): Promise<void> {
        if (this.failing) throw new Error('write rejected');
        await super.save(snapshot);
    }
}

/** 寫檔順序可控的存檔服務（PROG-2-10716）：每次 save 都排進 pending，由測試決定何時成功（寫入真正落盤）或被拒。 */
interface PendingWrite { snapshot: PlayerSaveSnapshot; settle(ok: boolean): Promise<void> }
class GatedSaveService implements SessionSaveService {
    public readonly pending: PendingWrite[] = [];
    private readonly inner: PlayerSaveService;
    constructor(adapter: MemoryStorageAdapter) { this.inner = new PlayerSaveService(adapter); }
    save(snapshot: PlayerSaveSnapshot): Promise<void> {
        return new Promise<void>((resolve, reject) => {
            this.pending.push({
                snapshot,
                settle: async (ok: boolean) => {
                    if (!ok) { reject(new Error('write rejected')); return; }
                    await this.inner.save(snapshot);
                    resolve();
                },
            });
        });
    }
    load(): Promise<PlayerSaveSnapshot | null> { return this.inner.load(); }
    lastLoadRecoveredFromBackup(): boolean { return this.inner.lastLoadRecoveredFromBackup(); }
}

/** 讓排隊中的微任務跑完（讀取基底、送出下一筆存檔都在這之後發生） */
async function flushMicrotasks(): Promise<void> {
    for (let i = 0; i < 50; i++) await Promise.resolve();
}

function makePracticeSession(service: SessionSaveService): { session: GameSession; events: string[] } {
    const session = new GameSession();
    session.setRosterStore(new InMemoryRosterStore([]));
    session.setSaveService(service);
    const events: string[] = [];
    session.setEventEmitter({ emit: (name) => { events.push(name); } });
    return { session, events };
}

interface HotspotRow { id: string; sceneId: string; game: string; labelKey: string; x: number; y: number; w: number; h: number }
const HOTSPOTS = (hotspotsJson as unknown as { hotspots: HotspotRow[] }).hotspots;

export function createLifeSkillPracticeHotspotsSuite(): TestSuite {
    const suite = new TestSuite('LifeSkillPracticeHotspots (PROG-2-10555)');

    suite.test('每個熱區的 game 都是已實作的練習，且 sceneId 非空', () => {
        assert.isTrue(HOTSPOTS.length > 0);
        for (const h of HOTSPOTS) {
            assert.isTrue(IMPLEMENTED_GAMES.includes(h.game));
            assert.isTrue(h.sceneId.length > 0);
        }
    });

    suite.test('熱區座標為 0～1 比例，且不超出畫面', () => {
        for (const h of HOTSPOTS) {
            assert.isTrue(h.x >= 0 && h.y >= 0 && h.w > 0 && h.h > 0);
            assert.isTrue(h.x + h.w <= 1 && h.y + h.h <= 1);
        }
    });

    suite.test('鍛造與釣魚各自的熱區 labelKey 在四語系都有翻譯', () => {
        for (const h of HOTSPOTS) {
            for (const [locale, dict] of Object.entries(LOCALES)) {
                assert.isTrue(typeof dict[h.labelKey] === 'string', `${locale} 缺少 ${h.labelKey}`);
            }
        }
    });

    suite.test('面板用到的 life.practice.* 鍵在四語系都存在（避免顯示 undefined 鍵）', () => {
        const keys = [...PANEL_KEYS, 'life.practice.hotspot.smithing', 'life.practice.hotspot.fishing'];
        for (const [locale, dict] of Object.entries(LOCALES)) {
            for (const k of keys) {
                assert.isTrue(typeof dict[k] === 'string', `${locale} 缺少 ${k}`);
            }
        }
    });

    suite.test('練習成功：經驗與本季次數一起寫入存檔，讀回後一致（PROG-2-10716）', async () => {
        const adapter = new MemoryStorageAdapter();
        const { session, events } = makePracticeSession(new FlakySaveService(adapter));
        const remainingBefore = session.practiceRemaining(PRACTICE_GEN);
        const out = await session.applyLifeSkillPractice(PRACTICE_GEN, PRACTICE_SKILL, WIN);
        assert.isTrue(out.ok);
        assert.isTrue(events.includes(GAME_SESSION_EVENTS.Saved));
        assert.equals(remainingBefore - 1, session.practiceRemaining(PRACTICE_GEN));

        const reloaded = makePracticeSession(new FlakySaveService(adapter)).session;
        assert.isTrue(await reloaded.load());
        assert.equals(session.lifeSkills.exp(PRACTICE_GEN, PRACTICE_SKILL), reloaded.lifeSkills.exp(PRACTICE_GEN, PRACTICE_SKILL));
        assert.equals(remainingBefore - 1, reloaded.practiceRemaining(PRACTICE_GEN));
    });

    suite.test('存檔被拒：回傳 saveFailed，經驗與本季次數回滾，不發 Saved（PROG-2-10716）', async () => {
        const flaky = new FlakySaveService(new MemoryStorageAdapter());
        const { session, events } = makePracticeSession(flaky);
        const expBefore = session.lifeSkills.exp(PRACTICE_GEN, PRACTICE_SKILL);
        const remainingBefore = session.practiceRemaining(PRACTICE_GEN);
        flaky.failing = true;
        const out = await session.applyLifeSkillPractice(PRACTICE_GEN, PRACTICE_SKILL, WIN);
        assert.isFalse(out.ok);
        assert.equals('saveFailed', out.reason ?? '');
        assert.equals(expBefore, session.lifeSkills.exp(PRACTICE_GEN, PRACTICE_SKILL));
        assert.equals(remainingBefore, session.practiceRemaining(PRACTICE_GEN));
        assert.isFalse(events.includes(GAME_SESSION_EVENTS.Saved));
    });

    suite.test('拒寫後恢復，重試只入帳一次（PROG-2-10716）', async () => {
        const adapter = new MemoryStorageAdapter();
        const flaky = new FlakySaveService(adapter);
        const { session } = makePracticeSession(flaky);
        const expBefore = session.lifeSkills.exp(PRACTICE_GEN, PRACTICE_SKILL);
        const remainingBefore = session.practiceRemaining(PRACTICE_GEN);

        flaky.failing = true;
        const failed = await session.applyLifeSkillPractice(PRACTICE_GEN, PRACTICE_SKILL, WIN);
        assert.equals('saveFailed', failed.reason ?? '');

        flaky.failing = false;
        const retried = await session.applyLifeSkillPractice(PRACTICE_GEN, PRACTICE_SKILL, WIN);
        assert.isTrue(retried.ok);
        assert.equals(expBefore + retried.gained, session.lifeSkills.exp(PRACTICE_GEN, PRACTICE_SKILL));
        assert.equals(remainingBefore - 1, session.practiceRemaining(PRACTICE_GEN));

        const reloaded = makePracticeSession(new FlakySaveService(adapter)).session;
        assert.isTrue(await reloaded.load());
        assert.equals(expBefore + retried.gained, reloaded.lifeSkills.exp(PRACTICE_GEN, PRACTICE_SKILL));
        assert.equals(remainingBefore - 1, reloaded.practiceRemaining(PRACTICE_GEN));
    });

    suite.test('交錯：A 慢失敗、B 成功（PROG-2-10716）', async () => {
        const adapter = new MemoryStorageAdapter();
        const gate = new GatedSaveService(adapter);
        const { session } = makePracticeSession(gate);
        const expBefore = session.lifeSkills.exp(PRACTICE_GEN, PRACTICE_SKILL);
        const remainingBefore = session.practiceRemaining(PRACTICE_GEN);

        const a = session.applyLifeSkillPractice(PRACTICE_GEN, PRACTICE_SKILL, WIN);
        const b = session.applyLifeSkillPractice(PRACTICE_GEN, PRACTICE_SKILL, WIN);
        await flushMicrotasks();
        assert.equals(1, gate.pending.length);

        await gate.pending[0].settle(false);
        const outA = await a;
        assert.equals('saveFailed', outA.reason ?? '');

        await flushMicrotasks();
        assert.equals(2, gate.pending.length);
        await gate.pending[1].settle(true);
        const outB = await b;
        assert.isTrue(outB.ok);

        const gained = outB.gained;
        assert.equals(expBefore + gained, session.lifeSkills.exp(PRACTICE_GEN, PRACTICE_SKILL));
        assert.equals(remainingBefore - 1, session.practiceRemaining(PRACTICE_GEN));

        const reloaded = makePracticeSession(new GatedSaveService(adapter)).session;
        assert.isTrue(await reloaded.load());
        assert.equals(expBefore + gained, reloaded.lifeSkills.exp(PRACTICE_GEN, PRACTICE_SKILL));
        assert.equals(remainingBefore - 1, reloaded.practiceRemaining(PRACTICE_GEN));
    });

    suite.test('交錯：A 慢成功、B 失敗，只留 A 的入帳（PROG-2-10716）', async () => {
        const adapter = new MemoryStorageAdapter();
        const gate = new GatedSaveService(adapter);
        const { session } = makePracticeSession(gate);
        const expBefore = session.lifeSkills.exp(PRACTICE_GEN, PRACTICE_SKILL);
        const remainingBefore = session.practiceRemaining(PRACTICE_GEN);

        const a = session.applyLifeSkillPractice(PRACTICE_GEN, PRACTICE_SKILL, WIN);
        const b = session.applyLifeSkillPractice(PRACTICE_GEN, PRACTICE_SKILL, WIN);
        await flushMicrotasks();
        assert.equals(1, gate.pending.length);

        await gate.pending[0].settle(true);
        const outA = await a;
        assert.isTrue(outA.ok);
        const gainedA = outA.gained;
        assert.equals(expBefore + gainedA, session.lifeSkills.exp(PRACTICE_GEN, PRACTICE_SKILL));

        await flushMicrotasks();
        assert.equals(2, gate.pending.length);
        await gate.pending[1].settle(false);
        const outB = await b;
        assert.equals('saveFailed', outB.reason ?? '');
        assert.equals(expBefore + gainedA, session.lifeSkills.exp(PRACTICE_GEN, PRACTICE_SKILL));
        assert.equals(remainingBefore - 1, session.practiceRemaining(PRACTICE_GEN));

        const reloaded = makePracticeSession(new GatedSaveService(adapter)).session;
        assert.isTrue(await reloaded.load());
        assert.equals(expBefore + gainedA, reloaded.lifeSkills.exp(PRACTICE_GEN, PRACTICE_SKILL));
        assert.equals(remainingBefore - 1, reloaded.practiceRemaining(PRACTICE_GEN));
    });

    suite.test('交錯：A、B 都失敗，記憶體與存檔都不入帳（PROG-2-10716）', async () => {
        const adapter = new MemoryStorageAdapter();
        const gate = new GatedSaveService(adapter);
        const { session } = makePracticeSession(gate);
        const expBefore = session.lifeSkills.exp(PRACTICE_GEN, PRACTICE_SKILL);
        const remainingBefore = session.practiceRemaining(PRACTICE_GEN);

        const a = session.applyLifeSkillPractice(PRACTICE_GEN, PRACTICE_SKILL, WIN);
        const b = session.applyLifeSkillPractice(PRACTICE_GEN, PRACTICE_SKILL, WIN);
        await flushMicrotasks();
        await gate.pending[0].settle(false);
        assert.equals('saveFailed', (await a).reason ?? '');
        await flushMicrotasks();
        await gate.pending[1].settle(false);
        assert.equals('saveFailed', (await b).reason ?? '');

        assert.equals(expBefore, session.lifeSkills.exp(PRACTICE_GEN, PRACTICE_SKILL));
        assert.equals(remainingBefore, session.practiceRemaining(PRACTICE_GEN));
        const reloaded = makePracticeSession(new GatedSaveService(adapter)).session;
        assert.isFalse(await reloaded.load());
    });

    suite.test('交錯：失敗後重試，只入帳一次（PROG-2-10716）', async () => {
        const adapter = new MemoryStorageAdapter();
        const gate = new GatedSaveService(adapter);
        const { session } = makePracticeSession(gate);
        const expBefore = session.lifeSkills.exp(PRACTICE_GEN, PRACTICE_SKILL);
        const remainingBefore = session.practiceRemaining(PRACTICE_GEN);

        const a = session.applyLifeSkillPractice(PRACTICE_GEN, PRACTICE_SKILL, WIN);
        await flushMicrotasks();
        await gate.pending[0].settle(false);
        assert.equals('saveFailed', (await a).reason ?? '');

        const retry = session.applyLifeSkillPractice(PRACTICE_GEN, PRACTICE_SKILL, WIN);
        await flushMicrotasks();
        await gate.pending[1].settle(true);
        const outRetry = await retry;
        assert.isTrue(outRetry.ok);
        assert.equals(expBefore + outRetry.gained, session.lifeSkills.exp(PRACTICE_GEN, PRACTICE_SKILL));
        assert.equals(remainingBefore - 1, session.practiceRemaining(PRACTICE_GEN));

        const reloaded = makePracticeSession(new GatedSaveService(adapter)).session;
        assert.isTrue(await reloaded.load());
        assert.equals(expBefore + outRetry.gained, reloaded.lifeSkills.exp(PRACTICE_GEN, PRACTICE_SKILL));
        assert.equals(remainingBefore - 1, reloaded.practiceRemaining(PRACTICE_GEN));
    });

    suite.test('練習暫停中啟動一般存檔：練習成功、一般存檔成功，不蓋掉練習（PROG-2-10716）', async () => {
        const adapter = new MemoryStorageAdapter();
        const gate = new GatedSaveService(adapter);
        const { session } = makePracticeSession(gate);
        const expBefore = session.lifeSkills.exp(PRACTICE_GEN, PRACTICE_SKILL);
        const remainingBefore = session.practiceRemaining(PRACTICE_GEN);

        const a = session.applyLifeSkillPractice(PRACTICE_GEN, PRACTICE_SKILL, WIN);
        await flushMicrotasks();
        assert.equals(1, gate.pending.length);
        const g = session.save();
        await flushMicrotasks();
        assert.equals(1, gate.pending.length);

        await gate.pending[0].settle(true);
        const outA = await a;
        assert.isTrue(outA.ok);
        await flushMicrotasks();
        assert.equals(2, gate.pending.length);
        await gate.pending[1].settle(true);
        await g;

        assert.equals(expBefore + outA.gained, session.lifeSkills.exp(PRACTICE_GEN, PRACTICE_SKILL));
        assert.equals(remainingBefore - 1, session.practiceRemaining(PRACTICE_GEN));
        const reloaded = makePracticeSession(new GatedSaveService(adapter)).session;
        assert.isTrue(await reloaded.load());
        assert.equals(expBefore + outA.gained, reloaded.lifeSkills.exp(PRACTICE_GEN, PRACTICE_SKILL));
        assert.equals(remainingBefore - 1, reloaded.practiceRemaining(PRACTICE_GEN));
    });

    suite.test('反向完成：一般存檔先啟動並成功，練習後啟動且失敗，存檔與記憶體都是 0（PROG-2-10716）', async () => {
        const adapter = new MemoryStorageAdapter();
        const gate = new GatedSaveService(adapter);
        const { session } = makePracticeSession(gate);
        const expBefore = session.lifeSkills.exp(PRACTICE_GEN, PRACTICE_SKILL);
        const remainingBefore = session.practiceRemaining(PRACTICE_GEN);

        const g = session.save();
        await flushMicrotasks();
        const a = session.applyLifeSkillPractice(PRACTICE_GEN, PRACTICE_SKILL, WIN);
        await flushMicrotasks();
        assert.equals(1, gate.pending.length);

        await gate.pending[0].settle(true);
        await g;
        await flushMicrotasks();
        assert.equals(2, gate.pending.length);
        await gate.pending[1].settle(false);
        assert.equals('saveFailed', (await a).reason ?? '');

        assert.equals(expBefore, session.lifeSkills.exp(PRACTICE_GEN, PRACTICE_SKILL));
        assert.equals(remainingBefore, session.practiceRemaining(PRACTICE_GEN));
        const reloaded = makePracticeSession(new GatedSaveService(adapter)).session;
        assert.isTrue(await reloaded.load());
        assert.equals(expBefore, reloaded.lifeSkills.exp(PRACTICE_GEN, PRACTICE_SKILL));
        assert.equals(remainingBefore, reloaded.practiceRemaining(PRACTICE_GEN));
    });

    suite.test('一般存檔先失敗、練習後成功：練習入帳且存檔保留（PROG-2-10716）', async () => {
        const adapter = new MemoryStorageAdapter();
        const gate = new GatedSaveService(adapter);
        const { session } = makePracticeSession(gate);
        const expBefore = session.lifeSkills.exp(PRACTICE_GEN, PRACTICE_SKILL);
        const remainingBefore = session.practiceRemaining(PRACTICE_GEN);

        const g = session.save();
        const a = session.applyLifeSkillPractice(PRACTICE_GEN, PRACTICE_SKILL, WIN);
        await flushMicrotasks();
        await gate.pending[0].settle(false);
        await g.catch(() => undefined);
        await flushMicrotasks();
        assert.equals(2, gate.pending.length);
        await gate.pending[1].settle(true);
        const outA = await a;
        assert.isTrue(outA.ok);

        assert.equals(expBefore + outA.gained, session.lifeSkills.exp(PRACTICE_GEN, PRACTICE_SKILL));
        assert.equals(remainingBefore - 1, session.practiceRemaining(PRACTICE_GEN));
        const reloaded = makePracticeSession(new GatedSaveService(adapter)).session;
        assert.isTrue(await reloaded.load());
        assert.equals(expBefore + outA.gained, reloaded.lifeSkills.exp(PRACTICE_GEN, PRACTICE_SKILL));
        assert.equals(remainingBefore - 1, reloaded.practiceRemaining(PRACTICE_GEN));
    });

    // 整合：GameSession → ApiSaveGateway → 本機 API（save.full 處理器）→ PlayerSaveService → 記憶體儲存；
    // 存檔被拒、重試、重載三情境都走真正的本機 API 鏈，不用假的存檔服務。
    suite.test('整合：本機 API 存檔被拒 → saveFailed 回滾 → 重試只入帳一次 → 重載一致（PROG-2-10716）', async () => {
        const adapter = new MemoryStorageAdapter();
        const flaky = new FlakyPlayerStore(adapter);
        const bundle = createLocalApi(flaky);
        const session = new GameSession();
        session.setRosterStore(new InMemoryRosterStore([]));
        session.setSaveService(new ApiSaveGateway(bundle.api));
        const remainingBefore = session.practiceRemaining(PRACTICE_GEN);
        const expBefore = session.lifeSkills.exp(PRACTICE_GEN, PRACTICE_SKILL);

        flaky.failing = true;
        const rejected = await session.applyLifeSkillPractice(PRACTICE_GEN, PRACTICE_SKILL, WIN);
        assert.equals('saveFailed', rejected.reason ?? '');
        assert.equals(expBefore, session.lifeSkills.exp(PRACTICE_GEN, PRACTICE_SKILL));
        assert.equals(remainingBefore, session.practiceRemaining(PRACTICE_GEN));

        flaky.failing = false;
        const retried = await session.applyLifeSkillPractice(PRACTICE_GEN, PRACTICE_SKILL, WIN);
        assert.isTrue(retried.ok);
        assert.equals(expBefore + retried.gained, session.lifeSkills.exp(PRACTICE_GEN, PRACTICE_SKILL));
        assert.equals(remainingBefore - 1, session.practiceRemaining(PRACTICE_GEN));

        const reloadBundle = createLocalApi(new FlakyPlayerStore(adapter));
        const reloaded = new GameSession();
        reloaded.setRosterStore(new InMemoryRosterStore([]));
        reloaded.setSaveService(new ApiSaveGateway(reloadBundle.api));
        assert.isTrue(await reloaded.load());
        assert.equals(expBefore + retried.gained, reloaded.lifeSkills.exp(PRACTICE_GEN, PRACTICE_SKILL));
        assert.equals(remainingBefore - 1, reloaded.practiceRemaining(PRACTICE_GEN));
    });

    return suite;
}
