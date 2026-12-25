/**
 * volunteer.ts — 自告奮勇（D1）量測：走正式 GameSession 推進季數，每季記錄任務板上每個任務 × 每位武將的
 * 加權主屬性、心情是否 EAGER、不含自告加成的成功率。只量不改。
 * 用法：node tools_node/cloud-sim/sim.js --script tools_node/cloud-sim/volunteer.ts --roster 8|14|20 [--seeds 16] [--seasons 24] [--out 檔]
 */
import * as fs from 'fs';
import { boot, readJson, rng } from './battle-core';
import { services } from '../../assets/scripts/core/managers/ServiceLoader';
import { parseSeasonPayrollConfig } from '../../assets/scripts/core/economy/SeasonPayrollRule';
import { MemoryStorageAdapter } from '../../assets/scripts/core/storage/MemoryStorageAdapter';
import { PlayerSaveService } from '../../assets/scripts/core/services/PlayerSaveService';
import { evaluateCandidate } from '../../assets/scripts/core/mission/MissionFitness';
import { realBundle } from '../../tests/mission/missionTestKit';

const arg = (k: string, d: string): string => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };

(async () => {
    await boot();
    const size = Number(arg('roster', '8')); const N = Number(arg('seeds', '16')); const S = Number(arg('seasons', '24'));
    const all = readJson('data/generals') as any[];
    const bundle: any = realBundle();
    const defOf = (id: string): any => bundle.defs.get ? bundle.defs.get(id) : bundle.defs[id];
    const rows: any[] = []; let currentTags = 0; let currentChecks = 0;
    for (let i = 0; i < N; i += 1) {
        services().initialize();
        const svc = services() as any; const s = services().session as any;
        const bag: Record<string, number> = { gold: 1000, gems: 1500 };
        svc.applyRewardConfig();
        services().bindWalletAuthority({ balance: (c: string) => bag[c] ?? 0, spend: (c: string, a: number) => { if ((bag[c] ?? 0) < a) return false; bag[c] -= a; return true; }, snapshot: () => ({ ...bag }), credit: (c: string, a: number) => { bag[c] = (bag[c] ?? 0) + a; } } as never);
        s.setSaveService(new PlayerSaveService(new MemoryStorageAdapter()));
        await s.startNewGameWithStarters(20261200 + i, all);
        s.setAutoSave(false); s.setDailyJadeServerProbe(() => false); s.configureFamily(readJson('data/family-config'));
        const rand = rng((20261200 + i) * 7919);
        // 超過 8 人的部分：從武將表隨機補（將階 0），模擬招募後的名冊
        const have = new Set(s.roster.map((g: any) => g.id));
        const pool = all.filter((g) => !have.has(g.id));
        const extra: any[] = [];
        while (have.size + extra.length < size) extra.push({ ...pool.splice(Math.floor(rand() * pool.length), 1)[0], generalRank: 0 });
        if (extra.length) await s.addGenerals(extra);
        const gold = { gold: () => bag.gold, spend: (n: number) => { if (bag.gold < n) return false; bag.gold -= n; return true; }, grant: (n: number) => { bag.gold += n; } };
        s.bindMissionData(bundle, gold);
        const payroll = parseSeasonPayrollConfig(readJson('data/season-payroll.provisional'))!;
        const epoch = Date.parse('2027-01-01T04:00:00Z');
        for (let q = 0; q < S; q += 1) {
            const board = s.missionService.getBoard();
            const open = ((board.value ?? board.data)?.missions ?? []).filter((m: any) => m.status === 'OPEN');
            const facts = s.missionGeneralFacts();
            const mood = new Map(facts.map((g: any) => [g.id, s.mindMoodOf(g.id)]));
            for (const m of open) {
                const def = defOf(m.defId ?? m.missionDefId ?? m.definitionId);
                if (!def) throw new Error(`找不到任務定義：${JSON.stringify(Object.keys(m))}`);
                const keys = def.requirement.keyStats; const total = Object.values(keys).reduce((a: number, b: any) => a + b, 0) as number;
                const gs = facts.map((g: any) => {
                    const prof = s.hallStageProfile(g.id);
                    currentChecks += 1; if (def.tags.some((t: string) => prof.roleTags.includes(t))) currentTags += 1;
                    const ev = evaluateCandidate(def, { variant: m.variant ?? null, intel: m.intel ?? 0 } as any, { ...g, volunteer: false }, {}, { executorAffinity: s._missionHost().affinityOf(g.id, def) });
                    return { id: g.id, v: Object.entries(keys).reduce((a, [k, w]) => a + (w as number) * (g.stats[k] ?? 0), 0) / total, e: mood.get(g.id) === 'EAGER' ? 1 : 0, r: ev.rate, b: ev.block.length ? 1 : 0 };
                });
                rows.push({ seed: i, q, def: def.id, theme: def.theme, diff: def.difficulty, keys, gs });
            }
            let done = 0;
            for (const m of open) {
                if (done >= 3) break;
                const r = await s.missionService.dispatch({ requestId: s.nextMissionRequestId(), missionId: m.id, generalIds: 'delegate' });
                if (r.ok) done += 1;
            }
            const eagerShare = facts.filter((g: any) => mood.get(g.id) === 'EAGER').length / facts.length;
            rows.push({ seed: i, q, season: true, eagerShare, open: open.length, roster: facts.length });
            await s.advanceSeason(epoch);
            await s.settleSeasonPayroll(payroll);
            await s.applySeasonEndGrainDelist(payroll);
        }
    }
    fs.writeFileSync(arg('out', 'temp/volunteer.json'), JSON.stringify({ size, N, S, currentTags, currentChecks, rows }));
    process.stdout.write(`rows ${rows.length} tagHits ${currentTags}/${currentChecks}\n`);
    process.exit(0);
})().catch((e) => { process.stderr.write(`${e.stack}\n`); process.exit(1); });
