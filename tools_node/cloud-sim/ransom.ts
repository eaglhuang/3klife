/** 俘虜贖金：走正式入口（開局→抓→關→報價→收錢放人），每位只算一次。只量不改。 */
import { boot, readJson } from './battle-core';
import { services } from '../../assets/scripts/core/managers/ServiceLoader';
import { MemoryStorageAdapter } from '../../assets/scripts/core/storage/MemoryStorageAdapter';
import { PlayerSaveService } from '../../assets/scripts/core/services/PlayerSaveService';
import { captiveCandidateIds } from '../../assets/scripts/core/systems/EncounterCaptive';
(async () => {
    await boot(); services().initialize();
    const s = services().session as any; const all = readJson('data/generals') as any[];
    s.setSaveService(new PlayerSaveService(new MemoryStorageAdapter()));
    await s.startNewGameWithStarters(20261200, all); s.setAutoSave(false);
    process.stdout.write(`名冊 ${s.roster.map((g: any) => g.id).join(',')}\n`);
    const enc = (readJson('data/encounters') as any).encounters;
    const list: any[] = Array.isArray(enc) ? enc : Object.values(enc);
    const order = (readJson('data/stage-season-schedule') as any).stageOrder as string[];
    const done = new Set<string>();
    for (const stage of order) {
        const e = list.find((x) => x.id === stage);
        // 虎牢關名單兩人：一場只抓一位，要贏兩次
        const wins = e.captiveGeneralIds?.length ?? 1;
        for (let w = 0; w < wins; w += 1) {
            let got = false;
            for (const id of captiveCandidateIds(e, e.enemyGeneralId)) {
                if (done.has(id)) continue;
                const rec = await s.capturePrisoner({ ...all.find((g) => g.id === id) });
                if (!rec) continue;
                const res = await s.resolvePrisoner(id, 'imprison');
                const offer = s.ransomOfferOf(id);
                process.stdout.write(`${stage} 第${w + 1}勝 ${id} 關押=${res?.ok} 贖金=${offer?.gold ?? '無報價'}\n`);
                if (offer) await s.acceptRansom(id, () => { });
                done.add(id); got = true; break;
            }
            if (!got) process.stdout.write(`${stage} 第${w + 1}勝 沒有可抓的\n`);
        }
    }
    process.exit(0);
})().catch((e) => { process.stderr.write(`${e.stack}\n`); process.exit(1); });
