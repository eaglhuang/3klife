/** SaveAutoResolve — 總PM 20261228-1558 的 5 種情境（用真的存檔服務產生檔案；伺服器以變數代替） */
import { assert, TestSuite } from './TestRunner';
import { GameSession } from '../assets/scripts/core/managers/GameSession';
import { PlayerSaveService, type PlayerSaveSnapshot } from '../assets/scripts/core/services/PlayerSaveService';
import { afterVerify, noteRestart, noteRestore, resolveSaves, summarizeSave, type SaveDecision } from '../assets/scripts/core/storage/SaveAutoResolve';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';

/** 一支手機：season＝第幾季（0 起算） */
function phone(gameId: string) {
    const service = new PlayerSaveService(new MemoryStorageAdapter());
    const template = new GameSession(1).createSnapshot();
    const play = async (season: number, game = gameId, recruited = true): Promise<PlayerSaveSnapshot> => {
        await service.save({
            ...template, npcPlayerId: game, savedAt: '2026-01-01T00:00:00.000Z',
            roster: (recruited ? [{ id: 'a', name: 'a' }] : []) as unknown as PlayerSaveSnapshot['roster'],
            gameTime: { ...template.gameTime, totalSeasonsElapsed: season, currentYear: 1 + Math.floor(season / 4), currentSeason: (1 + (season % 4)) as PlayerSaveSnapshot['gameTime']['currentSeason'] },
        });
        return (await service.load()) as PlayerSaveSnapshot;
    };
    /** 接回雲端＝把雲端那份整份寫進本機（流水號跟著接上） */
    const take = async (cloud: PlayerSaveSnapshot): Promise<PlayerSaveSnapshot> => {
        await service.save(cloud);
        return (await service.load()) as PlayerSaveSnapshot;
    };
    return { service, play, take };
}
const run = (local: PlayerSaveSnapshot | null, cloud: PlayerSaveSnapshot | null, retired: { local?: string[]; cloud?: string[] } = {}): SaveDecision =>
    resolveSaves(local && summarizeSave(local, 'acc', retired.local), cloud && summarizeSave(cloud, 'acc', retired.cloud));
const show = (d: SaveDecision) => `${d.action}/${d.reason}/${d.backup}`;

export function createSaveAutoResolveSuite(): TestSuite {
    const suite = new TestSuite('SaveAutoResolve (手機為主)');

    suite.test('離線玩三季後上線：用手機，不提示', async () => {
        const a = phone('g1');
        const cloud = await a.play(1);
        const local = await a.play(4);
        const d = run(local, cloud);
        assert.equals('use-local/local-ahead/null', show(d));
        assert.equals(null, d.notice);
        assert.equals('use-local/local-ahead/null', show(run(local, local)), '相等也用手機');
    });
    suite.test('重灌後登入：新局或沒有檔都接回，提示年季', async () => {
        const cloud = await phone('g1').play(6);
        const fresh = await phone('g2').play(0, 'g2', false);
        const d = run(fresh, cloud);
        assert.equals('adopt-cloud/fresh-device/local', show(d));
        assert.equals('2/3', `${d.notice?.year}/${d.notice?.season}`);
        assert.equals('adopt-cloud/fresh-device/null', show(run(null, cloud)));
    });
    suite.test('兩台輪流玩：落後的接回，接回後再玩會超前', async () => {
        const a = phone('g1');
        const b = phone('g2');
        let cloud = await a.play(1);
        cloud = await a.play(2);
        let onB = await b.take(cloud);
        onB = await b.play(3, 'g1');
        assert.equals('use-local/local-ahead/null', show(run(onB, cloud)));
        cloud = onB;
        assert.equals('adopt-cloud/cloud-ahead/local', show(run(await a.play(2), await b.play(5, 'g1'))));
        const back = await a.take(cloud);
        assert.equals('use-local/local-ahead/null', show(run(await a.play(4), back)));
    });
    suite.test('重新開始後同步：新編號不被雲端舊進度蓋回；另一台跟著換', async () => {
        const a = phone('g1');
        const old = await a.play(9);
        await a.service.restartWithBackup();
        const fresh = await a.play(0, 'g2');
        assert.equals('use-local/restarted/cloud', show(run(fresh, old, { local: ['g1'] })));
        assert.equals('use-local/restarted/cloud', show(run(await a.play(1, 'g2'), old, { local: ['g1'] })));
        assert.equals('adopt-cloud/restarted/local', show(run(old, fresh, { cloud: ['g1'] })));
    });
    suite.test('驗證沒通過：手機照玩不倒退，雲端不更新、記原因；沒回覆留著重送', async () => {
        const a = phone('g1');
        const cloud = await a.play(1);
        const local = await a.play(2);
        const out = afterVerify({ ok: false, reason: 'E703' });
        assert.equals('false/false/E703', `${out.keepPending}/${out.cloudUpdated}/${out.failureReason}`);
        assert.equals('use-local/local-ahead/null', show(run(local, cloud)));
        assert.equals(true, afterVerify(null).keepPending);
        assert.equals(true, afterVerify({ ok: true }).cloudUpdated);
    });
    suite.test('缺名冊不覆蓋；沒登入或不同帳號不比對；先比流水號再比年季、不看時鐘', async () => {
        const a = phone('g1');
        const one = await a.play(8);
        const two = await a.play(1);
        assert.equals('use-local/local-ahead/null', show(run(two, one)), '流水號大者勝');
        assert.equals('adopt-cloud/cloud-ahead/local', show(run({ ...one, savedAt: '2030-01-01T00:00:00.000Z', progressSeq: undefined }, two && { ...two, gameTime: one.gameTime && { ...one.gameTime, currentYear: 9 } })));
        assert.equals('keep-both/incomplete/null', show(run({ ...two, roster: [] }, one)));
        assert.equals('keep-both/incomplete/null', show(run(one, { ...two, roster: [] })));
        assert.equals('keep-both/not-comparable/null', show(resolveSaves(summarizeSave(one, null), summarizeSave(two, 'acc'))));
        assert.equals('keep-both/not-comparable/null', show(resolveSaves(summarizeSave(one, 'x'), summarizeSave(two, 'acc'))));
    });
    suite.test('還原上一局撤銷「編號已換掉」：剛還原的局不被雲端蓋掉', async () => {
        const old = await phone('old').play(4);
        const fresh = await phone('new').play(1);
        let record = noteRestart({ retired: [], revived: [] }, 'old');
        record = noteRestore(record, 'old', 'new');
        assert.equals('new/old', `${record.retired.join()}/${record.revived.join()}`);
        const local = summarizeSave(old, 'acc', record.retired, record.revived);
        for (const cloud of [fresh, await phone('third').play(2)]) {
            const d = resolveSaves(local, summarizeSave(cloud, 'acc', ['old']));
            assert.equals('use-local', d.action, d.reason);
            assert.equals('cloud', d.backup);
        }
    });

    return suite;
}
