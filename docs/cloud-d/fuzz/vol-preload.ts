/** 量「結算時重推是否自薦」與派出當下名單的一致率（只掛鉤，不改遊戲程式） */
// 8 種子×40 季：派出 984 件，自薦 349 件重推命中 262（漏 87：心情變了 80、其他武將 4、任務牆 3），誤判 0
const P = require('path'); const at = (p: string) => require(P.join(process.cwd(), 'assets/scripts/core/mission', p));
let planVolunteers: any, meetsVolunteerThreshold: any, findBranch: any, oDispatch: any, oSettle: any;
const stat: Record<string, number> = {}; const inc = (k: string) => { stat[k] = (stat[k] ?? 0) + 1; };
const truth = new Map<string, any>();
let n = 0;
(global as any).hookVol = () => {
const { OfflineMissionService } = at('service/OfflineMissionService');
({ planVolunteers, meetsVolunteerThreshold } = at('MissionVolunteer'));
({ findBranch } = at('MissionBranch'));
const proto: any = OfflineMissionService.prototype;
oDispatch = proto.dispatch;
proto.dispatch = function (cmd: any) { inc('calls_dispatch');
    const plan = this.getVolunteers(); const vol = plan[cmd.missionId];
    // 有人自薦時八成派他，樣本才夠
    if (vol && (n++ % 5) !== 0) cmd = { ...cmd, generalIds: [vol] };
    const eager: Set<string> = new Set(this._host.eagerGeneralIds());
    const season = this._host.season();
    const facts = new Map(this._generals().map((g: any) => [g.id, g]));
    const open = this._snap.missions.filter((m: any) => m.status === 'OPEN').map((m: any) => m.id).sort().join();
    const self = this;
    return oDispatch.call(this, cmd).then((r: any) => {
        if (r.ok) {
            const id = r.value.generalIds[0];
            truth.set(`${self._snap.rng.seed}:${cmd.missionId}@${r.value.returnSeason}`, { was: plan[cmd.missionId] === id, id, season, eager, facts: facts.get(id), open });
        }
        return r;
    });
};
function replan(svc: any, inst: any, season0: number): boolean {
    const missions: any[] = []; const sent = new Set<string>();
    for (const m of svc._snap.missions) {
        const def = svc._def(m); if (!def) continue;
        const lock = m.dispatch;
        if (lock) {
            const dur = Math.max(1, def.timing.durationSeasons + (findBranch(def, lock.branchId)?.modifiers.durationDelta ?? 0));
            const s = lock.returnSeason - dur;
            if (s === season0 && m.id !== inst.id) { missions.push({ id: m.id, def, dispatchedTo: lock.generalIds[0] }); sent.add(lock.generalIds[0]); continue; }
            if (m.id !== inst.id) continue;
        }
        if (m.spawnSeason <= season0 && season0 < m.expireSeason + 1) missions.push({ id: m.id, def });
    }
    const who = inst.dispatch.generalIds[0];
    const generals = svc._generals().map((g: any) => (sent.has(g.id) || g.id === who ? { ...g, block: g.block.filter((b: string) => b !== 'on-mission') } : g));
    return planVolunteers({ season: season0, saveSeed: svc._snap.rng.seed, missions, generals, eagerIds: svc._host.eagerGeneralIds(), tuning: svc._balance.volunteer }).get(inst.id) === who;
}
oSettle = proto._settle;
proto._settle = function (inst: any, season: number, ...rest: any[]) { inc('calls_settle');
    const lock = inst.dispatch; const t = lock && truth.get(`${this._snap.rng.seed}:${inst.id}@${lock.returnSeason}`);
    if (t) {
        const got = replan(this, inst, t.season);
        inc(`total`); inc(t.was ? (got ? 'vol_hit' : 'vol_miss') : got ? 'false_pos' : 'neg_ok');
        if (got !== t.was) {
            const def = this._def(inst); const now = this._generals().find((g: any) => g.id === t.id);
            const eagerNow: Set<string> = this._host.eagerGeneralIds();
            let why = '其他（候選人、任務牆或名額變了）';
            if (!now) why = '執行者已不在名冊';
            else if (t.eager.has(t.id) !== eagerNow.has(t.id)) why = '執行者心情變了';
            else if (def && meetsVolunteerThreshold(def, t.facts, this._balance.volunteer) !== meetsVolunteerThreshold(def, now, this._balance.volunteer)) why = '執行者能力跨過門檻';
            else if ([...t.eager].sort().join() !== [...eagerNow].sort().join()) why = '其他武將心情或名冊變了';
            inc(`why:${why}`);
        }
    }
    return oSettle.call(this, inst, season, ...rest);
};
};
process.on('exit', () => process.stderr.write('VOLSTAT ' + JSON.stringify(stat) + '\n'));
