/**
 * HeirUnificationSave1231 — heirCards（教官卡副本）與 unificationSeen（看過統一結局）的觸發情境與落盤量測（1231）
 *
 * 走正式入口：
 *   heirCards：GameSession.retireGeneral（退役產卡）→ save（stampSaveFields 寫 heirCards）→ load 讀回 → PlayerSaveService.restartWithBackup（換局）→ restoreFromRestartBackup（還原上一局）。
 *   unificationSeen：GameSession.pendingUnification（大廳 LobbyScene._maybeShowUnification 的判斷）→ markUnificationSeen（關結局頁時呼叫）→ save。
 * 觸發次數＝寫入 player.save 時帶該鍵的次數（記錄每一次寫入，不靠推論）。
 * 位元組數＝JSON.stringify(player.save) 的 UTF-8 位元組數；差額＝該鍵在落盤上的成本。
 */
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { LegacyService } from '../assets/scripts/core/services/LegacyService';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { createRivalWorld } from '../assets/scripts/core/systems/RivalNations';
import { backfillWorldCities } from '../assets/scripts/core/world/WorldLordSeason';
import { setWorldTableOnForTest } from '../assets/scripts/core/world/CityStartOwners';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import type { WorldCity } from '../assets/scripts/shared/lords/WorldTruth';
import { assert, TestSuite } from './TestRunner';

const K = 'player.save';
const SEED = 20261231;

function general(id: string, age: number, extra: Record<string, unknown> = {}): GeneralConfig {
    return {
        id, name: id, faction: 'shu', gender: '男', age, hp: 1000,
        vitality: 100, maxVitality: 100,
        str: 80, int: 60, lea: 70, pol: 50, cha: 60, luk: 40,
        ...extra,
    } as unknown as GeneralConfig;
}

/** 記錄每一次寫入 player.save 的內容（觸發次數與位元組數都從這裡量） */
class Recording extends MemoryStorageAdapter {
    writes: unknown[] = [];
    public override async set<T>(key: string, value: T): Promise<void> {
        if (key === K) this.writes.push(JSON.parse(JSON.stringify(value)));
        await super.set(key, value);
    }
    /** 寫入 player.save 且帶某鍵的次數（setIfMatches 內部同樣走 set，不另記，免得重複計） */

    count(field: string): number { return this.writes.filter((w) => !!w && typeof w === 'object' && (w as Record<string, unknown>)[field] !== undefined).length; }
}

const bytes = (value: unknown): number => Buffer.byteLength(JSON.stringify(value), 'utf8');

function newSession(adapter: Recording, roster: GeneralConfig[]): GameSession {
    const session = new GameSession();
    session.setRosterStore(new InMemoryRosterStore(roster));
    session.setSaveService(new PlayerSaveService(adapter));
    session.setLifecycle(new LegacyService(adapter));
    session.startNewGame(SEED);
    session.setRandomSource(() => 0.99);
    return session;
}

function loadingSession(adapter: Recording): GameSession {
    const session = new GameSession();
    session.setRosterStore(new InMemoryRosterStore([]));
    session.setSaveService(new PlayerSaveService(adapter));
    session.setLifecycle(new LegacyService(adapter));
    return session;
}

export function createHeirUnificationSave1231Suite(): TestSuite {
    const suite = new TestSuite('HeirUnificationSave1231');

    suite.test('heirCards：退役產卡 → 存檔寫入 heirCards（觸發 1 次）；讀回內容不變；沒卡時不寫；換局後還原上一局內容正確', async () => {
        const adapter = new Recording();
        const session = newSession(adapter, [general('vet', 70, { isHistorical: true, maxLifespan: 90 }), general('young', 30)]);

        // 沒卡：只存檔、不退役，不應帶 heirCards
        await session.save();
        assert.equals(0, adapter.count('heirCards'), '沒卡時不寫 heirCards');
        const bytesNoCard = bytes(adapter.writes[adapter.writes.length - 1]);

        // 退役（正式入口）→ 存檔
        // 退役本身會自動存檔（正式路徑）：這一次寫入就是觸發
        const card = await session.retireGeneral('vet');
        const withCard = adapter.writes[adapter.writes.length - 1] as Record<string, any>;
        assert.equals(1, adapter.count('heirCards'), '退役後存檔寫入 heirCards 1 次');
        assert.equals(1, withCard.heirCards.mentor.length, '副本含 1 張教官卡');
        assert.equals(card.uid, withCard.heirCards.mentor[0].uid, '副本是退役產生的那張');
        assert.equals(0, withCard.heirCards.spirit.length);
        const bytesOneCard = bytes(withCard);
        assert.equals(2, adapter.writes.length, '沒卡存檔 1 次＋退役自動存檔 1 次');

        // 讀回
        const back = loadingSession(adapter);
        assert.isTrue(await back.load(), '讀檔成功');
        const reread = await new PlayerSaveService(adapter).load();
        assert.equals(card.uid, reread?.heirCards?.mentor[0]?.uid, '讀回仍有同一張卡');

        // 換局（正式入口：重新開始留備份）→ 還原上一局
        const service = new PlayerSaveService(adapter);
        const restarted = await service.restartWithBackup(Date.now());
        assert.isTrue(restarted.ok, '換局成功');
        assert.equals(null, (await new PlayerSaveService(adapter).load()), '換局後主檔已清');
        const restored = await new PlayerSaveService(adapter).restoreFromRestartBackup(Date.now());
        assert.isTrue(restored.ok, '還原成功');
        // 還原後：卡片本體（mentor_cards companion）回來；主檔不帶副本（換局備份剝除副本，PlayerSaveService.ts:2006）
        const localCards = (await adapter.get<Array<{ uid: string; name: string }>>('mentor_cards')) ?? [];
        assert.equals(1, localCards.length, '還原後本機教官卡 1 張');
        assert.equals(card.uid, localCards[0].uid, '還原後卡片本體 uid 正確');
        assert.equals('vet', localCards[0].name, '還原後卡片本體內容正確');
        const afterRestore = await new PlayerSaveService(adapter).load();
        assert.equals(undefined, afterRestore?.heirCards, '還原後主檔不帶副本（設計如此）');
        // 還原後讀進遊戲再存一次：副本重新標上同一張卡（觸發第 2 次）
        const resumed = loadingSession(adapter);
        assert.isTrue(await resumed.load(), '還原後讀進遊戲');
        await resumed.save();
        const reSaved = adapter.writes[adapter.writes.length - 1] as Record<string, any>;
        assert.equals(card.uid, reSaved.heirCards?.mentor?.[0]?.uid, '還原後再存，副本是同一張卡');
        assert.equals(2, adapter.count('heirCards'), '退役存檔 1 次＋還原後再存 1 次');

        // 量測（1 張）
        console.log(`[heirCards] 落盤 無卡=${bytesNoCard} 1張=${bytesOneCard} 差=${bytesOneCard - bytesNoCard} 副本子樹=${bytes(withCard.heirCards)}`);
    });

    suite.test('heirCards：實際可達的最大張數（連續退役 N 位年滿 60 的武將）；量落盤位元組數', async () => {
        const n = 10;
        const roster = Array.from({ length: n }, (_, i) => general(`g${i}`, 70, { isHistorical: true, maxLifespan: 90 }));
        const adapter = new Recording();
        const session = newSession(adapter, roster);
        for (let i = 0; i < n; i++) await session.retireGeneral(`g${i}`);
        await session.save();
        const last = adapter.writes[adapter.writes.length - 1] as Record<string, any>;
        assert.equals(n, last.heirCards?.mentor?.length, `${n} 張卡全數帶入副本`);
        console.log(`[heirCards] 落盤 ${n}張=${bytes(last)} 副本子樹=${bytes(last.heirCards)}`);
    });

    suite.test('unificationSeen：看過結局寫入 unificationSeen（觸發 1 次）；重讀不再跳；重複關閉不再寫；新局清掉', async () => {
        setWorldTableOnForTest(true);
        try {
            const adapter = new Recording();
            const session = newSession(adapter, []);
            await session.setRivals(createRivalWorld());
            const inner = session as unknown as { _worldSave: { worldCities: Record<string, WorldCity> } };
            const ids = Object.keys(backfillWorldCities('sili', createRivalWorld().nations));
            inner._worldSave = { ...inner._worldSave, worldCities: Object.fromEntries(ids.map((id) => [id, { ownerId: 'player', garrison: 0 }])) };
            assert.isTrue(session.pendingUnification() !== null, '全城歸玩家 → 結局待看');

            await session.markUnificationSeen();
            assert.equals(1, adapter.count('unificationSeen'), '關結局頁後寫入 unificationSeen 1 次');
            const written = adapter.writes[adapter.writes.length - 1] as Record<string, unknown>;
            assert.equals(true, written.unificationSeen);
            const bytesSeen = bytes(written);

            await session.markUnificationSeen();
            assert.equals(1, adapter.count('unificationSeen'), '重複關閉不再寫');

            // 讀回：不再重播
            const back = loadingSession(adapter);
            assert.isTrue(await back.load());
            assert.isTrue(back.pendingUnification() === null, '讀回不再跳結局');

            // 新局：startNewGame 清旗標（GameSession.startNewGame），存檔不再帶鍵
            const fresh = newSession(adapter, []);
            await fresh.setRivals(createRivalWorld());
            const fresh2 = fresh as unknown as { _worldSave: { worldCities: Record<string, WorldCity> } };
            fresh2._worldSave = { ...fresh2._worldSave, worldCities: Object.fromEntries(ids.map((id) => [id, { ownerId: 'player', garrison: 0 }])) };
            assert.isTrue(fresh.pendingUnification() !== null, '新局可再跳');
            assert.equals(undefined, fresh.createSnapshot().unificationSeen, '新局快照沒有此鍵');

            const noFlag = { ...written };
            delete (noFlag as Record<string, unknown>).unificationSeen;
            console.log(`[unificationSeen] 落盤 有=${bytesSeen} 無=${bytes(noFlag)} 差=${bytesSeen - bytes(noFlag)}`);
        } finally { setWorldTableOnForTest(null); }
    });

    return suite;
}
