// 子嗣在當內政主事時，學府「入學」鈕仍可按，按下只顯示通用錯誤。重現成功 exit 1。
import { boot, req, out } from './world';
import { OPS, makeCtx } from './ops';
(async () => {
    const w = await boot(null, { seed: 1 });
    const S = w.S, ui: any = {};
    await OPS.season.run(makeCtx(w, 1, ui, () => {}));
    await OPS.season.run(makeCtx(w, 2, ui, () => {}));   // 拿到入學令
    const { domesticSessionDeps } = req('ui/core/DomesticSessionDeps');
    const d = domesticSessionDeps(S, { t: (k: string) => k, choose: async (t: any) => S.chooseDomesticTask(t, () => {}), tuning: () => ({}) });
    const assigned = d.assign('farming', 'zhao-yun');
    let notes = '';
    const r = await OPS.academyEnroll.run(makeCtx(w, 3, ui, (s) => { notes += s; }));
    out(`趙雲任主事=${JSON.stringify(assigned)}；入學=${r} ${notes}`);
    process.exit(r === 'rej' && /generic/.test(notes) ? 1 : 0);
})().catch((e) => { out(e.stack); process.exit(2); });
