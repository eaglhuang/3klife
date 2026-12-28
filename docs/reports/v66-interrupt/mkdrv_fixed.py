import sys,re
src=open(sys.argv[1]).read()
def rep(a,b,n=1):
    global src
    assert src.count(a)>=1,a
    src=src.replace(a,b,n)
# 固定亂數：可逐區塊重設；只留一份真 Date
rep("const rand = seeded(Number(process.env.TEN_SEED || 20261227));","let gen = seeded(1);\nconst rand = () => gen();")
rep("const RealDate = Date;","const RealDate: DateConstructor = ((global as any).__RealDate ??= Date);")
rep("export async function playTenYears(): Promise<any> {","export async function makeGame(H: any): Promise<any> {")
rep("    const session = services().session;\n    const generals","""    const session = services().session;
    const panels = require('../assets/scripts/ui/scenes/lobby/LobbySeasonPanels');
    const YES = require('../assets/scripts/core/systems/YearEndSettlement');
    await H.boot(s, session, data);
    const generals""")
# 開局／讀檔
a=src.index("    // ── 開新檔：開場面板流程 ──"); b=src.index("    const enc = data('data/encounters').encounters;")
block=src[a:b]; src=src[:a]+"    if (!H.resume) {\n"+block+"    }\n"+src[b:]
rep("    let battleSeed = 1000;","    let battleSeed = 1000;")
# 守城編制畫面腳本
rep("    let ZZ: any = null;","    let ZZ: any = null;")
rep("    ZZ = zzInstall();\n","""    ZZ = zzInstall();
    const pctx: any = { panelT: (k: string) => k, generals, year1Goals: null };
    const pending: Promise<any>[] = [];
    s.event.on(require('../assets/scripts/core/managers/GameSession').GAME_SESSION_EVENTS.YearEnded, (p: any) => { if (p?.year > 0) pending.push(panels.settleYearEndReward(pctx, p.year).claim); });
    // 同 LobbyScene._reopenUnwatchedCeremony，再把典禮看完
    const ceremony = async () => {
        await Promise.all(pending.splice(0)); await flush(10);
        panels.restoreUnfinishedCeremony(pctx);
        await panels.retryYearEndReward(pctx);
        const year = YES.unwatchedCeremonyYear(session.clanUuid);
        if (year > 0 && year <= session.lastCeremonyYear) {
            await (YES.yearEndSettlementOf(session.clanUuid)?.claim);
            await session.markYearEndCeremonySeen();
            const held = YES.yearEndSettlementOf(session.clanUuid); if (held) held.watched = true;
        }
        await flush(10);
    };
""")
rep("    const playSeason = async () => {\n        const { currentYear: Y, currentSeason: S } = session.gameTime;","""    const playSeason = async (skip = 0) => {
        const { currentYear: Y, currentSeason: S } = session.gameTime;
        let bi = 0;
        // 一個動作區塊：固定亂數與時鐘、記交界；續玩時略過已做完的
        const B = async (name: string) => {
            const i = bi++;
            if (i < skip) return false;
            const n = Y * 1000 + S * 100 + i;
            gen = seeded(n * 7919 + H.seed); battleSeed = n * 10; tick = RealDate.UTC(2026, 11, 27) + n * 100000;
            session.setRandomSource(rand);
            await flush(2);
            await H.mark({ y: Y, s: S, block: i, name, mem: { born: [...born], enrolledYear, heirBattles: heirBattles.map((h) => ({ ...h })) } });
            return true;
        };""")
# 各區塊守門
def wrap(start, end, name):
    global src
    a=src.index(start); b=src.index(end,a)
    body=src[a:b]
    src=src[:a]+"        if (await B('%s')) {\n"%name+body+"        }\n"+src[b:]
rep("        if (PLAY !== 'idle') {\n\n","        {\n\n")
marks=[("        // 大街認識少年","meet"),("        // 內政\n","domestic"),("        // 行會雜差","errand"),("        // 手藝修習","practice"),("        // 金幣招募","goldSummon"),
("        if (scene._localGachaService.getCurrencyAmount('tickets')","ticket"),("        if (session.pendingSeasonEvent)","seasonEvent"),("        // 媒人說親","matchmaker"),("        // 結緣","breed"),
("        // 子嗣 5 歲","fate"),("        for (let i = 0; i < 4 && session.pendingLineageMilestone","lineage"),("        // 學府（春季","academy"),("        // 任務牆派遣","mission"),("        // 領地升級","territory"),
("        // 出征（子嗣","sortie"),("        if (session.pendingAmiLetters?.()?.length) { await","ami"),("        if (session.marriageProposal)","marriage"),("        if (session.getDeployableGenerals().length > 0 && S === 4","tail")]
for i,(m,n) in enumerate(marks[:-1]):
    wrap(m, marks[i+1][0], n)
wrap("        if (explore && EXPLORE) await explore.season(rec);","        if (explore && PLAY === 'spend'","explore")
rep("        await seeStories();\n        // 託付的孩子","        if (await B('stories')) await seeStories();\n        // 託付的孩子")
rep("        for (let attempt = 0; attempt < 6 && session.gameTime.totalSeasonsElapsed === before; attempt++) {","""        await B('advance');
        for (let attempt = 0; attempt < 6 && session.gameTime.totalSeasonsElapsed === before; attempt++) {""")
rep("                if (/defense/.test(b.id)) await scene._resumeYearEndRollover();","""                if (/defense/.test(b.id)) { await B('rollover'); await scene._resumeYearEndRollover(); }""")
rep("        await seeStories();\n        ZZ.after();\n        rec.events.push","""        if (await B('ceremony')) await ceremony();
        if (await B('afterStories')) await seeStories();
        ZZ.after();
        rec.events.push""")
# 讀檔後學府修業中：走 openSession 接著念（大廳「學府修業中」入口）
rep("        const list = academyCandidates(ctrl).sort(","        let child = '';\n        if (session.isAcademyActive) { await ctrl.openSession(); child = session.academyRecord?.committed?.childId; ctrl.settlePendingGraduation(); await flush(20); }\n        else {\n        const list = academyCandidates(ctrl).sort(")
rep("        const child = ctrl._currentChild().id;\n","        child = ctrl._currentChild().id;\n")
rep("        rec.done.push('入學:' + child);\n","        rec.done.push('入學:' + child);\n        }\n")
rep("            if (list.length && !session.isAcademyActive && session.itemCount","            if (session.isAcademyActive) { enrolledYear = Y; await playAcademy(rec); }\n            else if (list.length && session.itemCount")
# 主迴圈換成外部控制
a=src.index("    const stable = (o: any)"); b=src.index("if (require.main === module)")
src=src[:a]+"""    const setMem = (m: any) => { born.length = 0; born.push(...m.born); enrolledYear = m.enrolledYear; heirBattles.length = 0; heirBattles.push(...m.heirBattles); };
    return { session, s, scene, playSeason, ceremony, seeStories, setMem, errors };
}
"""
open(sys.argv[2],'w').write(src)
