// 同一位武將可同時出「任務牆任務」與「打工派遣」。重現成功 exit 1。
import { boot, clock, out } from './world';
(async () => {
    const w = await boot(null, { seed: 1 });
    const S = w.S, ms = S.missionService;
    for (const m of ms.getBoard().value.missions) {
        const cands = ms.getCandidates(m.id);
        const c = cands.ok && cands.value.find((k: any) => k.block.length === 0);
        if (!c) continue;
        const r = await ms.dispatch({ requestId: S.nextMissionRequestId('dispatch'), missionId: m.id, generalIds: [c.generalId] });
        if (!r.ok) continue;
        const idle = S.dispatchIdleGenerals(clock.now).some((g: any) => g.id === c.generalId);
        const job = S.dispatchBoardRows(clock.now)[0];
        const d = S.dispatchJobById(job.id ?? job.jobId ?? job.job?.id, clock.now, c.generalId);
        out(`任務 ${m.id} 派 ${c.generalId}；派遣板仍列為可派=${idle}；打工派遣成功=${d.ok}`);
        process.exit(d.ok && S.hallBusyGeneralIds().includes(c.generalId) ? 1 : 0);
    }
    out('沒有可派的任務'); process.exit(2);
})().catch((e) => { out(e.stack); process.exit(2); });
