// 有父母的武將：存檔裡沒有 mentorIds，讀檔後多出 mentorIds=[父, 母]（讀檔遷移每次都跑）。出現就 exit 1。
import { boot, out, req } from './world';
(async () => {
    const w = await boot(null, { seed: 1 });
    let S = w.S;
    const kid = S.roster.find((g: any) => g.id === 'zhao-yun');
    await S.addGenerals([{ ...w.gens.find((g: any) => g.id === 'guan-yu'), id: 'probe-child', fatherId: kid.id }]);
    await S.save();
    const a = S.roster.find((g: any) => g.id === 'probe-child').mentorIds;
    S = (await boot(w.adapter, null)).S;
    const b = S.roster.find((g: any) => g.id === 'probe-child').mentorIds;
    out(`讀檔前 mentorIds=${JSON.stringify(a)}，讀檔後=${JSON.stringify(b)}`);
    process.exit(!a && b ? 1 : 0);
})().catch((e) => { out(e.stack); process.exit(2); });
