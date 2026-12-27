def sub(p, a, b):
    s = open(p).read(); assert s.count(a) == 1, (p, a); open(p, 'w').write(s.replace(a, b))
import sys
n = sys.argv[1]
if n == '1':
    p = 'assets/scripts/ui/core/FirstYearMoments.ts'
    sub(p, "    save(): Promise<void>;\n}", "    save(): Promise<void>;\n    /** 壓住存檔到回傳的函式被呼叫：發獎和「不計年收入」要落在同一筆 */\n    holdActionSaves?(): () => Promise<void>;\n}")
    sub(p, "    let first = false;\n    try {", "    let first = false;\n    const release = ports.holdActionSaves?.();\n    try {")
    sub(p, "        first = !isApiFail(res) && !res.result.replayed;\n    } catch { /* 下次再試 */ }\n", "        first = !isApiFail(res) && !res.result.replayed;\n        if (first) ports.excludeFromYearSilverIncome(moment.silver);\n    } catch { /* 下次再試 */ }\n")
    sub(p, "        return false;\n    }\n    ports.excludeFromYearSilverIncome(moment.silver);\n", "        await release?.();\n        return false;\n    }\n    await release?.();\n")
    sub('assets/scripts/ui/scenes/lobby/FirstYearMomentsFlow.ts', "        save: async () => { if (session.hasSaveService) await session.save(); },\n", "        save: async () => { if (session.hasSaveService) await session.save(); },\n        holdActionSaves: () => session.holdActionSaves(),\n")
    sub('tests/FirstYearMoments.test.ts', "    suite.test('只領一次：", """    suite.test('關遊戲也不半套：任何一筆寫檔都不會有「賞賜已領、年收入還沒扣回」', async () => {
        const writes: string[] = [];
        let granted = false, income = 100, held = 0, dirty = false;
        const persist = (): void => { if (held) { dirty = true; return; } writes.push(`${granted}:${income}`); };
        await claimFirstYearMoment({
            api: { cmd: (async () => { granted = true; income += FIRST_YEAR_MOMENTS.yearEnd.silver; persist(); return { ok: true, result: { replayed: false, plan: [] } }; }) as never },
            creditFame: (n) => n,
            excludeFromYearSilverIncome: (n) => { income -= n; },
            save: async () => persist(),
            holdActionSaves: () => { held += 1; return async () => { held -= 1; if (dirty) { dirty = false; persist(); } }; },
        }, 'yearEnd');
        assert.isTrue(writes.length > 0 && writes.every((w) => w === 'true:100'), writes.join());
    });

    suite.test('只領一次：""")
if n == '2':
    p = 'assets/scripts/ui/scenes/lobby/LobbySeasonPanels.ts'
    sub(p, """    const outcome = await claimYearEndRewards(services().api, result, () => services().session.save());
    services().session.excludeFromYearSilverIncome(outcome.silver);
    // 扣回年收入後要再存一次，否則存檔裡仍含賞賜
    if (outcome.silver > 0) await services().session.save().catch(() => undefined);
    return outcome;""", """    // 進大廳補送時沒有外層壓存檔：發獎和扣回年收入要落在同一筆
    const release = services().session.holdActionSaves();
    try {
        const outcome = await claimYearEndRewards(services().api, result, () => services().session.save());
        services().session.excludeFromYearSilverIncome(outcome.silver);
        // 扣回年收入後要再存一次，否則存檔裡仍含賞賜
        if (outcome.silver > 0) await services().session.save().catch(() => undefined);
        return outcome;
    } finally {
        await release();
    }""")
    p = 'tests/YearEndSettleWithoutCeremony.test.ts'
    sub(p, "    suite.test('重複結算不重做、不清新年度戰功'", """    suite.test('進大廳補送賞賜時關遊戲：每一筆寫檔的年收入都已扣回賞賜', async () => {
        await withWorld(async ({ panels, ctx, session }) => {
            await year(session);
            // 只記了典禮分數、賞賜還沒入帳的狀態
            await session.recordYearEndCeremonyScore(session.gameTime.currentYear - 1, 9999);
            const writes: any[] = [];
            const service = session._save;
            const real = service.save.bind(service);
            service.save = async (snap: any, rev?: number) => { writes.push(JSON.parse(JSON.stringify(snap))); await real(snap, rev); };
            session.setAutoSave(true);
            const before = session.createSnapshot().resources?.yearSilverIncome ?? 0;
            const silver0 = session.silverLedger.silverBalance();
            await panels.retryYearEndReward(ctx);
            assert.isTrue(session.silverLedger.silverBalance() > silver0, '有入帳');
            const paid = writes.filter((w) => (w.rewardMeta?.grants ?? []).some((g: any) => String(g.key).startsWith('yearEnd:')));
            assert.isTrue(paid.length > 0, '有寫檔');
            assert.isTrue(paid.every((w) => (w.resources?.yearSilverIncome ?? 0) <= before), paid.map((w) => w.resources?.yearSilverIncome).join());
        });
    });

    suite.test('重複結算不重做、不清新年度戰功'""")
if n == '3':
    p = 'assets/scripts/ui/core/Year1GoalsController.ts'
    sub(p, "    excludeFromYearSilverIncome(amount: number): void;\n}", "    excludeFromYearSilverIncome(amount: number): void;\n    /** 壓住存檔到回傳的函式被呼叫：發獎、記已領、不計年收入要落在同一筆 */\n    holdActionSaves?(): () => Promise<void>;\n}")
    sub(p, """        const outcome = await claim(goal, kind);
        if (!outcome.ok) return 0;
        await session.markYear1GoalClaimed(goal.id);
        if (outcome.silver > 0) session.excludeFromYearSilverIncome(outcome.silver);
""", """        const release = session.holdActionSaves?.();
        let outcome: Year1ClaimOutcome;
        try {
            outcome = await claim(goal, kind);
            if (!outcome.ok) return 0;
            if (outcome.silver > 0) session.excludeFromYearSilverIncome(outcome.silver);
            await session.markYear1GoalClaimed(goal.id);
        } finally {
            await release?.();
        }
""")
    sub('assets/scripts/ui/scenes/lobby/LobbySeasonPanels.ts', "        excludeFromYearSilverIncome: (amount) => services().session.excludeFromYearSilverIncome(amount),\n    };", "        excludeFromYearSilverIncome: (amount) => services().session.excludeFromYearSilverIncome(amount),\n        holdActionSaves: () => services().session.holdActionSaves(),\n    };")
    sub('tests/Year1Goals.test.ts', "    suite.test('沒有子嗣時親子互動", """    suite.test('領目標獎勵時關遊戲：任何一筆寫檔都不會有「已入帳、年收入沒扣回」', async () => {
        const writes: string[] = [];
        let paid = false, income = 100, held = 0, dirty = false;
        const persist = (): void => { if (held) { dirty = true; return; } writes.push(`${paid}:${income}`); };
        const controller = new Year1GoalsController({
            session: {
                year1Goals: normalizeYear1GoalsState({ completed: ['y1_first_battle'] }),
                currentYear: 1,
                markYear1GoalClaimed: async () => persist(),
                excludeFromYearSilverIncome: (n) => { income -= n; },
                holdActionSaves: () => { held += 1; return async () => { held -= 1; if (dirty) { dirty = false; persist(); } }; },
            },
            claim: async () => { paid = true; income += 25; persist(); return { ok: true, silver: 25, replayed: true } as never; },
            t: (key) => key,
            toast: () => undefined,
        });
        await (controller as any)._claimOne({ id: 'y1_first_battle' }, 'goal');
        assert.isTrue(writes.length > 0 && writes.every((w) => w === 'true:100'), writes.join());
    });

    suite.test('沒有子嗣時親子互動""")
