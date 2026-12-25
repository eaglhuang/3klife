import { TestSuite, assert } from '../../../../tests/TestRunner';
import { createLocalApi } from '../../../../assets/scripts/core/api/localserver/createLocalApi';
import { ApiSaveGateway } from '../../../../assets/scripts/core/api/localserver/ApiSaveGateway';
import { PLAYER_SAVE_KEY } from "../../../../assets/scripts/core/services/PlayerSaveService";
import { generals, makeSession, PlayerSaveService, MemoryStorageAdapter } from './common';
class Flaky extends MemoryStorageAdapter {
    public failGets = 0;
    public async get<T>(key: string): Promise<T | null> {
        if (this.failGets > 0 && key === PLAYER_SAVE_KEY) { this.failGets--; throw new Error('UnknownError: IndexedDB read failed'); }
        return super.get<T>(key);
    }
}
export function createLoadErrorSuite(): TestSuite {
    const suite = new TestSuite('一次性讀檔錯誤不應讓舊進度被新局覆蓋');
    suite.test('讀檔失敗一次 → 大廳開新局並存檔兩次 → 舊進度應仍找得回', async () => {
        const db = new Flaky();
        const boot = () => makeSession(((sv) => new ApiSaveGateway(createLocalApi(sv).api, sv))(new PlayerSaveService(db)));
        const old = boot();
        await old.startNewGameWithStarters(5, generals, {});
        for (let i = 0; i < 3; i++) await old.advanceSeason();
        await old.save();
        await old.save();
        const seasons = old.gameTime.totalSeasonsElapsed;
        const s = boot();
        await db.init?.();
        let threw = false;
        db.failGets = 1;
        try { await s.load(); } catch { threw = true; }
        assert.isTrue(threw, 'load 應丟錯（LobbyScene 接住後從新局開始）');
        // LobbyScene._advanceOpening → _recordOpeningPhase → session.setOpeningPhase（正式預設自動存檔開著）；旁白開始、進入宿命各記一次
        s.setAutoSave(true);
        await s.setOpeningPhase('intro').catch(() => undefined); // 修好的版本會拒絕存檔
        await s.setOpeningPhase('destiny').catch(() => undefined);
        const left: string[] = [];
        for (const [k, v] of ((db as any)._store ?? (db as any)._data ?? new Map()) as Map<string, any>) {
            const o = typeof v === 'string' ? JSON.parse(v) : v;
            if (o?.gameTime) left.push(k + '=第' + o.gameTime.totalSeasonsElapsed + '季');
        }
        assert.isTrue(left.length > 0, '讀不到儲存內容 ' + Object.keys(db).join());
        assert.isTrue(left.some((x) => x.endsWith('=第' + seasons + '季')), '舊進度第 ' + seasons + ' 季已無任何副本；儲存裡只剩 ' + left.join('、'));
    });
    return suite;
}
