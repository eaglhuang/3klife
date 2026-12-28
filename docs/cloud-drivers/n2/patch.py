p='/tmp/claude-0/s/290967889439/scratchpad/wt-fy2/tests/zzIntDrv.ts'
s=open(p).read()
def rep(a,b):
    global s
    assert a in s,a
    s=s.replace(a,b,1)
rep("        panels.restoreUnfinishedCeremony(pctx);\n","")
rep("    const ceremony = async () => {\n","""    // 回大廳：同 LobbyScene start（託付的孩子）＋_settleYear1Goals
    const lobby = async () => {
        const E = require('../assets/scripts/ui/scenes/lobby/FirstYearEntrust');
        if (E.settleEntrustedChild(() => {}) && session.hasSaveService) await session.save();
        const { Year1GoalsController } = require('../assets/scripts/ui/core/Year1GoalsController');
        const { claimYear1GoalReward } = require('../assets/scripts/core/systems/Year1GoalsReward');
        session.syncYear1Goals();
        await new Year1GoalsController({ session: {
            get year1Goals() { return session.year1Goals; }, get currentYear() { return session.gameTime.currentYear; }, get hasNurtureChild() { return false; },
            isAdultHousehold: () => session.isAdultHousehold(), markYear1GoalClaimed: (id: string) => session.markYear1GoalClaimed(id),
            excludeFromYearSilverIncome: (a: number) => session.excludeFromYearSilverIncome(a) },
            claim: (g: any, k: any) => claimYear1GoalReward(services().api, g, k), t: (k: string) => k, toast: () => {}, get table() { return session.year1GoalTable; } } as any).settle();
        await require('../assets/scripts/ui/scenes/lobby/FirstYearMomentsFlow').playDueFirstYearMoments({ isValid: true });
        await flush(5);
    };
    const ceremony = async () => {
""")
rep("        await flush(10);\n    };\n","        await flush(10);\n        await lobby();\n    };\n")
rep("        await B('advance');\n","""        if (await B('lobby')) await lobby();
        if (await B('yearcard')) await require('../assets/scripts/ui/scenes/lobby/FirstYearMomentsFlow').playFirstYearYearEndCard({ isValid: true });
        await B('advance');
""")
open(p,'w').write(s)
