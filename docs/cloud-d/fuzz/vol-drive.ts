/** 每季派任務（自薦者多半照派），中間穿插其他亂按操作 */
// 跑法（需含 9fd14ca999）：SEEDS=1-8 node node_modules/ts-node/dist/bin.js --transpile-only -r ./tests/register-cc-test-stub.js -r ./tests/register-tsconfig-test-paths.js -r ./docs/cloud-d/fuzz/vol-preload.ts --project tsconfig.test.json docs/cloud-d/fuzz/vol-drive.ts
const path = require('path'); const at = (p: string) => require(path.join(process.cwd(), 'docs/cloud-d/fuzz', p));
const { boot } = at('world'); const { OPS, makeCtx } = at('ops');
(async () => {
    const log = (s: string) => process.stderr.write(s + '\n'); console.log = console.warn = console.info = console.error = () => {};
    const [a, b] = (process.env.SEEDS ?? '1-10').split('-').map(Number);
    for (let seed = a; seed <= b; seed++) {
        const w = await boot(null, { seed }); const ui: any = {}; (global as any).hookVol();
        let r = seed * 7919; const rnd = () => ((r = (r * 48271) % 2147483647) / 2147483647);
        const names = Object.keys(OPS).filter((k) => k !== 'season' && !/reload|save|load|restart|import/i.test(k));
        let step = 0, sent = 0;
        for (let q = 0; q < 40; q++) {
            const acts = async (n: number) => { for (let i = 0; i < n; i++) { const k = names[Math.floor(rnd() * names.length)]; try { await OPS[k].run(makeCtx(w, Math.floor(rnd() * 2147483647), ui, () => {})); } catch { /* 單步失敗不影響量測 */ } } step += n; };
            await acts(6);
            const ms = w.S.missionService; const board = ms.getBoard();
            const open = board.ok ? board.value.missions.filter((m: any) => m.status !== 'ACTIVE') : [];
            // 先派有人自薦的，再派其他
            if (process.env.DBG && q === 0) log('hooked=' + String(ms.dispatch).includes('calls_dispatch') + ' ' + ms.constructor.name + ' ' + Object.keys(require.cache).filter((k) => k.includes('OfflineMissionService')).join());
            const vol = ms.getVolunteers();
            open.sort((x: any, y: any) => Number(!!vol[y.id]) - Number(!!vol[x.id]));
            for (const m of open.slice(0, 3)) {
                const c = ms.getCandidates(m.id); const el = c.ok ? c.value.filter((k: any) => k.block.length === 0) : [];
                if (!el.length) continue;
                const res = await ms.dispatch({ requestId: w.S.nextMissionRequestId('dispatch'), missionId: m.id, generalIds: [el[Math.floor(rnd() * el.length)].generalId] });
                if (res.ok) sent++;
                await acts(2);
            }
            await acts(4);
            await OPS.season.run(makeCtx(w, q + 1, ui, () => {}));
        }
        log(`seed=${seed} 派出 ${sent}`);
    }
    process.exit(0);
})().catch((e) => { process.stderr.write(e.stack + '\n'); process.exit(2); });
