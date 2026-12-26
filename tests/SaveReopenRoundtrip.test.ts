/**
 * SaveReopenRoundtrip.test.ts — 自動存檔開著時關掉遊戲再開，設定與進度都要在（PROG-2-12445）
 *
 * 「重新開啟」＝同一份儲存後端，換全新的 GameSession、PlayerSaveService、共通 API（記憶體狀態全丟）。
 * 存檔路徑與正式遊戲相同：GameSession → ApiSaveGateway → 共通 API → PlayerSaveService。
 * 全程不呼叫 session.save()，只靠自動存檔。
 */
import { assert, TestSuite } from './TestRunner';
import { ApiSaveGateway } from '../assets/scripts/core/api/localserver/ApiSaveGateway';
import { createLocalApi } from '../assets/scripts/core/api/localserver/createLocalApi';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import { PlayerSaveService, type PlayerSaveSnapshot } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { AudioSystem } from '../assets/scripts/core/systems/AudioSystem';
import {
    AUDIO_PREFS_KEY, loadAutoPausePref, loadBattleControlPrefs, loadJuicePrefs, loadReduceMotionPref, parseAudioPrefs,
    saveBattleControlPrefs, saveJuicePrefs, saveReduceMotionPref, toggleAutoPausePref,
} from '../assets/scripts/core/systems/BattleSettingsView';
import { ITEM_WOOD } from '../assets/scripts/core/systems/ItemDef';
import { isSeasonAutoShowOn, setSeasonAutoShowOn } from '../assets/scripts/ui/world/SeasonAutoShowPref';

/** 寫入要花時間、而且越早的寫入越慢：抓得到「舊存檔後寫完、蓋掉新存檔」 */
class SlowAdapter extends MemoryStorageAdapter {
    private _delay = 12;
    async set<T>(key: string, value: T): Promise<void> {
        const copy = JSON.parse(JSON.stringify(value)) as T;
        const ms = this._delay;
        this._delay = Math.max(0, this._delay - 2);
        if (ms > 0) await new Promise((r) => setTimeout(r, ms));
        await super.set(key, copy);
    }
}

function general(id: string): GeneralConfig {
    return { id, name: id, faction: 'shu', gender: '男', age: 30, hp: 1000, maxLifespan: 70, str: 50, int: 50, cha: 50, luk: 10 } as unknown as GeneralConfig;
}

function open(adapter: MemoryStorageAdapter, roster: GeneralConfig[]): GameSession {
    const session = new GameSession();
    session.setRosterStore(new InMemoryRosterStore(roster));
    session.setSaveService(new ApiSaveGateway(createLocalApi(new PlayerSaveService(adapter), { now: () => 1_000 }).api));
    session.setGovernanceEventRandom(() => 0.99);
    session.setSeasonEventRandom(() => 0.99);
    session.setChronicleRandom(() => 0);
    return session;
}

const settle = (): Promise<void> => new Promise((r) => setTimeout(r, 150));

/** 物件鍵排序後再轉字串：讀檔會重組物件，鍵的先後順序不算差異 */
function canonical(value: unknown): string | undefined {
    return JSON.stringify(value, (_k, v: unknown) => (v && typeof v === 'object' && !Array.isArray(v)
        ? Object.fromEntries(Object.entries(v).sort(([x], [y]) => (x < y ? -1 : 1)))
        : v));
}

/** 逐欄比對，失敗時點名是哪一欄；存檔時間本來就會變，不比 */
function assertSameProgress(before: PlayerSaveSnapshot, after: PlayerSaveSnapshot): void {
    const a = JSON.parse(JSON.stringify(before)) as Record<string, unknown>;
    const b = JSON.parse(JSON.stringify(after)) as Record<string, unknown>;
    const diff = Array.from(new Set([...Object.keys(a), ...Object.keys(b)]))
        .filter((k) => k !== 'savedAt' && canonical(a[k]) !== canonical(b[k]));
    assert.equals('', diff.join(','), `重新開啟後不一樣的欄位：${diff.map((k) => `${k} ${JSON.stringify(a[k])?.slice(0, 200)} → ${JSON.stringify(b[k])?.slice(0, 200)}`).join('；')}`);
}

/** 測試期間換上假的本機儲存，結束還原 */
async function withLocalStorage(run: () => Promise<void> | void): Promise<void> {
    const g = globalThis as { localStorage?: unknown };
    const old = Object.getOwnPropertyDescriptor(g, 'localStorage');
    const map = new Map<string, string>();
    Object.defineProperty(g, 'localStorage', {
        configurable: true, writable: true,
        value: {
            getItem: (k: string) => map.get(k) ?? null,
            setItem: (k: string, v: string) => { map.set(k, String(v)); },
            removeItem: (k: string) => { map.delete(k); },
        },
    });
    try {
        await run();
    } finally {
        if (old) Object.defineProperty(g, 'localStorage', old);
        else delete g.localStorage;
    }
}

export function createSaveReopenRoundtripSuite(): TestSuite {
    const suite = new TestSuite('SaveReopenRoundtrip（自動存檔後重開，PROG-2-12445）');

    suite.test('玩一段、推進兩季後重開：整份進度逐欄相同，年季、主將、收藏、物品都在', async () => {
        const adapter = new MemoryStorageAdapter();
        const first = open(adapter, [general('zhao-yun'), general('liu-bei'), general('guan-yu')]);
        await first.markOpeningLetterSeen();
        await first.setLeadGeneral('zhao-yun');
        await first.toggleFavorite('guan-yu');
        await first.addItem(ITEM_WOOD, 7);
        await first.advanceSeason();
        await first.advanceSeason();
        await first.setExpertView(true);
        await settle();

        const again = open(adapter, []);
        assert.isTrue(await again.load());
        assert.equals(2, again.gameTime.totalSeasonsElapsed);
        assert.equals('guan-yu', again.favoriteGeneralIds.join(','));
        assert.equals(7, again.itemCount(ITEM_WOOD));
        assert.equals(3, again.roster.length);
        const a = first.createSnapshot();
        assert.equals('zhao-yun', a.leadGeneralId ?? '');
        // 專家視圖是唯一刻意不帶回來的：讀檔一律當作關閉
        assert.isFalse(again.expertView);
        const { expertView: _dropped, ...kept } = a;
        assertSameProgress(kept as typeof a, again.createSnapshot());
    });

    suite.test('重開後再自動存檔、再重開：不會被空白新局蓋掉，進度繼續累積', async () => {
        const adapter = new MemoryStorageAdapter();
        const first = open(adapter, [general('zhao-yun'), general('liu-bei')]);
        await first.advanceSeason();
        await first.toggleFavorite('liu-bei');
        const second = open(adapter, []);
        assert.isTrue(await second.load());
        await second.toggleFavorite('zhao-yun');
        await second.advanceSeason();
        const third = open(adapter, []);
        assert.isTrue(await third.load());
        assert.equals(2, third.gameTime.totalSeasonsElapsed);
        assert.equals('liu-bei,zhao-yun', [...third.favoriteGeneralIds].sort().join(','));
        assertSameProgress(second.createSnapshot(), third.createSnapshot());
    });

    suite.test('連續操作、寫入有快有慢：最後留下的是最新進度，不是先送出的舊進度', async () => {
        const adapter = new SlowAdapter();
        const first = open(adapter, [general('zhao-yun'), general('liu-bei')]);
        await Promise.all([first.markOpeningLetterSeen(), first.toggleFavorite('zhao-yun'), first.addItem(ITEM_WOOD, 3), first.toggleFavorite('liu-bei'), first.addItem(ITEM_WOOD, 4)]);
        await settle();
        const again = open(adapter, []);
        assert.isTrue(await again.load());
        assertSameProgress(first.createSnapshot(), again.createSnapshot());
    });

    suite.test('季報：未讀的重開後仍未讀，讀過的重開後不再跳', async () => {
        const adapter = new MemoryStorageAdapter();
        const first = open(adapter, [general('zhao-yun')]);
        await first.advanceSeason();
        const unread = open(adapter, []);
        assert.isTrue(await unread.load());
        assert.isTrue(unread.seasonChronicleUnread);
        assert.equals(JSON.stringify(first.seasonChronicle), JSON.stringify(unread.seasonChronicle));
        // 季報二選一可能被資料開關關掉（PROG-2-12367）：有出題才作答，作答結果也要留著
        if (unread.seasonChronicle.encounterId) assert.isTrue((await unread.resolveCityEncounter(1, { gold: () => 0, spendGold: () => false })).ok);
        await unread.markSeasonChronicleRead();
        const read = open(adapter, []);
        assert.isTrue(await read.load());
        assert.isFalse(read.seasonChronicleUnread);
        assert.isFalse(read.chronicleShouldOpen('daily-first-login'));
        assert.equals(JSON.stringify(unread.seasonChronicle), JSON.stringify(read.seasonChronicle));
    });

    suite.test('關掉市井奇遇→自動存檔→重開→打開：待選的還能選一次，已答的仍是已答，獎勵都不重發（PROG-2-12452）', async () => {
        const adapter = new MemoryStorageAdapter();
        const on = (roster: GeneralConfig[]): GameSession => { const s = open(adapter, roster); s.setStreetEncounterEnabled(true); s.setChronicleRandom(() => 0.99); return s; };
        const off = (): GameSession => { const s = open(adapter, []); s.setStreetEncounterEnabled(false); return s; };
        const purse = (): { left: number; gold: () => number; spendGold: (n: number) => boolean } => {
            const p = { left: 500, gold: () => p.left, spendGold: (n: number) => { p.left -= n; return true; } };
            return p;
        };
        // 關著開一次、靠自動存檔寫回，期間不能作答
        const playWhileOff = async (tag: string): Promise<void> => {
            const s = off();
            assert.isTrue(await s.load());
            assert.equals(null, s.seasonChronicle.encounterId, `${tag}：關著不顯示`);
            const p = purse();
            const fame = s.fame;
            assert.isFalse((await s.resolveCityEncounter(0, p)).ok, `${tag}：關著不能作答`);
            assert.equals(500, p.left);
            assert.equals(fame, s.fame);
            await s.toggleFavorite('liu-bei');
            await settle();
        };

        const first = on([general('zhao-yun'), general('liu-bei')]);
        await first.advanceSeason();
        const pendingId = first.seasonChronicle.encounterId;
        assert.equals('TAOIST', pendingId ?? '', '前提：待選的是避世道人（聲望 +30）');
        await settle();
        await playWhileOff('待選');

        const again = on([]);
        assert.isTrue(await again.load());
        assert.equals(pendingId, again.seasonChronicle.encounterId);
        assert.equals(null, again.seasonChronicle.encounterChoice, '待選的仍是待選');
        const fameBefore = again.fame;
        const paid = purse();
        assert.isTrue((await again.resolveCityEncounter(0, paid)).ok);
        assert.equals(480, paid.left);
        assert.equals(fameBefore + 30, again.fame, '獎勵發一次');
        await settle();
        await playWhileOff('已答');

        const last = on([]);
        assert.isTrue(await last.load());
        assert.equals(pendingId, last.seasonChronicle.encounterId);
        assert.equals(0, last.seasonChronicle.encounterChoice, '已答的仍是已答');
        assert.equals(fameBefore + 30, last.fame, '重開不重發');
        const repeat = purse();
        assert.isFalse((await last.resolveCityEncounter(0, repeat)).ok, '不能再答一次');
        assert.equals(500, repeat.left);
        assert.equals(fameBefore + 30, last.fame);
        assert.isFalse(last.chronicleShouldOpen('daily-first-login'));
    });

    suite.test('設定：音樂、音效、減少動態、頓格、自動暫停、倍速、自動代打、季末自動演出，重開後照舊；重新開始一局也不動', async () => {
        await withLocalStorage(async () => {
            const audio = new AudioSystem();
            audio.setBgmMuted(true);
            audio.setSfxMuted(true);
            saveJuicePrefs({ ...loadJuicePrefs(), hitStop: false });
            saveReduceMotionPref(true);
            toggleAutoPausePref();
            saveBattleControlPrefs({ speed: 2 });
            saveBattleControlPrefs({ autoPlay: true });
            setSeasonAutoShowOn(false);

            const adapter = new MemoryStorageAdapter();
            const first = open(adapter, [general('zhao-yun')]);
            await first.advanceSeason(); // 自動存檔不可動到設定
            const check = (when: string): void => {
                const raw = (globalThis as unknown as { localStorage: Storage }).localStorage.getItem(AUDIO_PREFS_KEY);
                const prefs = parseAudioPrefs(raw); // AudioSystem.setup 開機時讀的就是這一份
                assert.isTrue(prefs.bgmMuted && prefs.sfxMuted, `${when}：音樂音效`);
                assert.isFalse(loadJuicePrefs().hitStop, `${when}：頓格`);
                assert.isTrue(loadReduceMotionPref(), `${when}：減少動態`);
                assert.isTrue(loadAutoPausePref(), `${when}：自動暫停`);
                assert.equals('{"speed":2,"autoPlay":true,"wholeBoard":false}', JSON.stringify(loadBattleControlPrefs()), `${when}：戰鬥控制`);
                assert.isFalse(isSeasonAutoShowOn(), `${when}：季末自動演出`);
            };
            assert.isTrue(await open(adapter, []).load());
            check('重開');
            assert.isTrue((await new PlayerSaveService(adapter).restartWithBackup(1)).ok);
            check('重新開始一局');
        });
    });

    return suite;
}
