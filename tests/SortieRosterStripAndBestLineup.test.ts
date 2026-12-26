// 出征編制底列（節點池窗口）與一鍵最佳陣容接線（PROG-2-11488）：純函式窗口、底列文案、套用與復原。
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import { computeStripWindow, clampStripScroll, stripFrameRgb } from '../assets/scripts/ui/core/SortieRosterStripWindow';
import { SortieSetupController, type SortieSetupDeps } from '../assets/scripts/ui/core/SortieSetupController';
import { parsePreBattleWeights } from '../assets/scripts/core/systems/PreBattleRecommend';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import type { DeployCheck } from '../assets/scripts/core/systems/BattleRoster';
import { zhTwLookup } from './SortieZhTwLookup';
import { sortieSkillHintOf, buildSortieSkillHintBody } from '../assets/scripts/ui/core/SortieSkillHint';

type Session = SortieSetupDeps['session'];

function loadWeights() {
    const file = path.resolve(__dirname, '../assets/resources/data/prebattle-recommend-weights.json');
    return parsePreBattleWeights(JSON.parse(fs.readFileSync(file, 'utf8')));
}

function general(id: string, name: string, aptitude: Record<string, string>, lea = 60, str = 60): GeneralConfig {
    return { id, name, lea, str, int: 50, pol: 50, troopAptitude: aptitude } as unknown as GeneralConfig;
}

/** 有狀態的假 session：記住主將、參謀、後勤與卡組，讓套用與復原可被驗證 */
function fakeSession(roster: GeneralConfig[], blocked: Record<string, DeployCheck> = {}) {
    const state = { lead: null as string | null, strategist: null as string | null, deputy: null as string | null, deck: [] as string[] };
    const check = (id: string): DeployCheck => blocked[id] ?? { eligible: true, reasons: [] };
    const find = (uid: string | null) => (uid ? roster.find((g) => g.id === uid) ?? null : null);
    const session = {
        get leadGeneralId() { return state.lead; },
        get deck() { return [...state.deck]; },
        roster,
        tallyCards: { t1: { templateId: 'cav_card' } },
        sortieSupport: {},
        military: {},
        pendingSceneGambit: null,
        checkDeployable: check,
        getDeployableGenerals: () => roster.filter((g) => check(g.id).eligible),
        setPendingSceneGambitArmed: async () => true,
        setSortieSupport(s: string | null, d: string | null, c?: string | null) {
            if (c !== undefined) state.lead = c;
            state.strategist = s;
            state.deputy = d;
            return { ok: true, issues: [] };
        },
        getSortieSupportSummary: () => ({ strategist: find(state.strategist), deputy: find(state.deputy), strategistBonus: { maxTacticBonus: 0, startTacticBonus: 0 }, deputyBonus: { startingFoodBonus: 0 } }),
        getSortieInput: () => null,
        setLeadGeneral: async (id: string | null) => { state.lead = id; return true; },
        setDeck: async (ids: readonly string[]) => { state.deck = [...ids]; return [...ids]; },
    } as unknown as Session;
    return { session, state };
}

function controllerFor(roster: GeneralConfig[], opts: { blocked?: Record<string, DeployCheck>; tutorial?: boolean; enemy?: GeneralConfig | null } = {}) {
    const { session, state } = fakeSession(roster, opts.blocked);
    const weights = loadWeights();
    const ctrl = new SortieSetupController({
        session,
        lookup: zhTwLookup(),
        isTutorialBattle: () => opts.tutorial ?? false,
        getEnemyGeneral: () => (opts.enemy === undefined ? general('enemy', '敵將', { CAVALRY: 'A' }) : opts.enemy),
        prebattle: {
            weights,
            encounters: () => [],
            currentEncounterId: () => null,
            cards: () => [{ cardId: 'cav_card', name: '騎兵卡', unitType: 'cavalry', rarity: 'normal' }],
        },
        best: { counterTable: { cavalry: 'shield', shield: 'archer', archer: 'infantry', infantry: 'pikeman', pikeman: 'cavalry' } },
    });
    return { ctrl, state };
}

export function createSortieRosterStripSuite(): TestSuite {
    const suite = new TestSuite('SortieRosterStrip (出征底列窗口與一鍵最佳陣容接線 PROG-2-11488)');

    suite.test('底列窗口：沒有武將時不畫任何格', () => {
        const win = computeStripWindow({ total: 0, cellWidth: 120, gap: 8, viewportWidth: 800, scrollX: 0 });
        assert.equals(win.first, 0);
        assert.equals(win.end, 0);
        assert.equals(win.poolSize, 0);
    });

    suite.test('底列窗口：節點數與名冊人數無關（10 人與 1000 人同一上限）', () => {
        const small = computeStripWindow({ total: 30, cellWidth: 120, gap: 8, viewportWidth: 800, scrollX: 0 });
        const large = computeStripWindow({ total: 1000, cellWidth: 120, gap: 8, viewportWidth: 800, scrollX: 4000 });
        assert.equals(large.poolSize, small.poolSize);
        assert.isTrue(large.poolSize <= 12);
    });

    suite.test('底列窗口：捲到中段時只畫可視範圍加緩衝，且範圍包含可視格', () => {
        const step = 128;
        const win = computeStripWindow({ total: 100, cellWidth: 120, gap: 8, viewportWidth: 800, scrollX: step * 50 });
        assert.isTrue(win.first <= 50);
        assert.isTrue(win.end >= 50 + 800 / step);
        assert.isTrue(win.end - win.first <= win.poolSize);
    });

    suite.test('底列窗口：捲動量夾在 0 與最大值之間', () => {
        assert.equals(clampStripScroll(-50, 10, 120, 8, 800), 0);
        const contentWidth = 10 * 120 + 9 * 8;
        assert.equals(clampStripScroll(999999, 10, 120, 8, 800), contentWidth - 800);
        assert.equals(clampStripScroll(999999, 3, 120, 8, 800), 0);
    });

    suite.test('底列文案：可出戰無原因，不可出戰附最易解決原因與解決提示', () => {
        const roster = [general('g-ok', '甲', { CAVALRY: 'A' }), general('g-tired', '乙', { CAVALRY: 'A' })];
        const { ctrl } = controllerFor(roster, { blocked: { 'g-tired': { eligible: false, reasons: ['low-vitality'] } } });
        const cells = ctrl.rosterStripCells();
        const ok = cells.find((c) => c.id === 'g-ok');
        const tired = cells.find((c) => c.id === 'g-tired');
        assert.isTrue(ok?.eligible === true && ok.reasonText === null && ok.fixText === null);
        assert.equals(tired?.reasonText, '精力不足');
        assert.equals(tired?.fixText, '過一季或做休養就能恢復');
        assert.equals(tired?.name, '乙');
    });

    suite.test('一鍵最佳陣容：套用會寫入主將與理由，復原會回到原編制', async () => {
        const roster = [
            general('g-pike', '長槍將', { PIKEMAN: 'A' }, 50, 50),
            general('g-str', '強將', { CAVALRY: 'A' }, 95, 95),
        ];
        const { ctrl, state } = controllerFor(roster);
        const applied = await ctrl.applyBestLineup();
        assert.isTrue(applied);
        assert.equals(state.lead, 'g-pike');
        assert.isTrue(ctrl.getView().enabled.btnUndoBestLineup === true);
        const undone = await ctrl.undoBestLineup();
        assert.isTrue(undone);
        assert.equals(state.lead, null);
        assert.equals(state.deck.length, 0);
        assert.isTrue(ctrl.getView().enabled.btnUndoBestLineup === false);
    });

    suite.test('一鍵最佳陣容：教學戰不排，只顯示提示並不改動編制', async () => {
        const roster = [general('g-pike', '長槍將', { PIKEMAN: 'A' })];
        const { ctrl, state } = controllerFor(roster, { tutorial: true });
        assert.isFalse(await ctrl.applyBestLineup());
        assert.equals(state.lead, null);
        assert.equals(ctrl.getView().texts.sortieNotice, '教學戰不用排，直接出征');
    });

    suite.test('一鍵最佳陣容：沒有可出戰武將時不改動任何東西', async () => {
        const roster = [general('g-a', '甲', { PIKEMAN: 'A' })];
        const { ctrl, state } = controllerFor(roster, { blocked: { 'g-a': { eligible: false, reasons: ['occupied'] } } });
        assert.isFalse(await ctrl.applyBestLineup());
        assert.equals(state.lead, null);
        assert.isFalse(ctrl.getView().enabled.btnUndoBestLineup === true);
    });

    suite.test('頭像框色：女粉紅、男與未知淺藍（PROG-2-11947）', () => {
        const pink = stripFrameRgb('女');
        const blue = stripFrameRgb('男');
        assert.equals(stripFrameRgb('female').r, pink.r);
        assert.equals(stripFrameRgb(undefined).b, blue.b);
        assert.isTrue(pink.r > pink.b - 100 && pink.r > blue.r);
        assert.isTrue(blue.b > blue.r);
    });

    suite.test('底列頭像為 Sprite 元件、不留文字頭像節點，性別框重用單一 Graphics（PROG-2-11947）', () => {
        const src = fs.readFileSync(path.resolve(__dirname, '../assets/scripts/ui/core/SortieRosterStrip.ts'), 'utf8');
        assert.isTrue(src.includes('avatarNode.addComponent(GeneralArtView)'));
        assert.isTrue(src.includes('addComponent(Graphics)'));
        assert.isTrue(src.includes('generalGenderOf'));
    });

    suite.test('底列技能提示：已解鎖奧義與戰法計數，未解鎖只在說明裡標轉數（PROG-2-12588）', () => {
        const g = {
            ...general('g-s', '乙', { PIKEMAN: 'A' }),
            rebirthCount: 1,
            tacticSlots: [{ slotId: 's1', tacticId: 't1' }, { slotId: 's2', tacticId: 't2' }],
            ultimateSlots: [
                { slot: 1, ultimateId: 'u1', unlockReincarnation: 1, isUnlocked: true },
                { slot: 2, ultimateId: 'u2', unlockReincarnation: 2 },
            ],
        } as unknown as GeneralConfig;
        const hint = sortieSkillHintOf(g);
        assert.equals(hint.tacticIds.length, 2);
        assert.equals(hint.ultimateIds.join(','), 'u1');
        assert.equals(hint.lockedUltimates[0].unlockReincarnation, 2);
        const { ctrl } = controllerFor([g]);
        const cell = ctrl.rosterStripCells()[0];
        assert.equals(cell.tacticCount, 2);
        assert.equals(cell.ultimateCount, 1);
        const body = buildSortieSkillHintBody(hint, {
            tactics: new Map([['t1', { id: 't1', displayName: '火計', descKey: 'tactic.desc.t1' } as never]]),
            ultimates: new Map([['u1', { id: 'u1', name: '天崩', description: '全軍突擊' } as never], ['u2', { id: 'u2', name: '地裂' } as never]]),
            describeTactic: (key) => (key === 'tactic.desc.t1' ? '燒敵陣' : undefined),
        });
        assert.isTrue(body.includes('天崩：全軍突擊'));
        assert.isTrue(body.includes('地裂（2 轉解鎖）'));
        assert.isTrue(body.includes('火計：燒敵陣'));
        assert.isTrue(body.includes('無名戰法') && !body.includes('t2'));
        assert.isTrue(buildSortieSkillHintBody(sortieSkillHintOf(undefined), { tactics: new Map(), ultimates: new Map(), describeTactic: () => undefined }).includes('沒有可用'));
    });

    suite.test('奧義提示：學府提前送的奧義（isUnlocked=true、轉數不夠）列為可用，與戰場一致', () => {
        const hint = sortieSkillHintOf({
            ...general('g-stale', '丙', { PIKEMAN: 'A' }),
            rebirthCount: 1,
            ultimateSlots: [{ slot: 2, ultimateId: 'u1', unlockReincarnation: 2, isUnlocked: true }],
        } as unknown as GeneralConfig);
        assert.equals(hint.ultimateIds.join(','), 'u1');
        assert.equals(hint.lockedUltimates.length, 0);
    });

    // 奧義提示必須與戰場實際會放的招一致（戰場規則見 BattleSceneLoader.buildUltimateSkills）
    const skillNameOf = (id: string): string => (id === 'zhao-yun-pierce' ? '龍膽突破' : id === 'generic-all-out-charge' ? '全軍突擊' : id);

    suite.test('奧義提示對齊戰場：趙雲型（奧義全未轉生解鎖、有主技能）仍顯示奧標記並列出主技能', () => {
        const g = {
            ...general('g-zy', '趙雲', { CAVALRY: 'A' }),
            skillId: 'zhao-yun-pierce',
            rebirthCount: 0,
            ultimateSlots: [1, 2, 3, 4, 5].map((n) => ({ slot: n, ultimateId: `zy-u${n}`, unlockReincarnation: n + 1 })),
        } as unknown as GeneralConfig;
        const { ctrl } = controllerFor([g]);
        assert.isTrue(ctrl.rosterStripCells()[0].ultimateCount > 0);
        const hint = sortieSkillHintOf(g, new Map([['zy-u1', { id: 'zy-u1', name: '天龍', battleSkillId: 'zhao-yun-pierce' } as never]]));
        const body = buildSortieSkillHintBody(hint, { tactics: new Map(), ultimates: new Map([['zy-u1', { id: 'zy-u1', name: '天龍' } as never]]), describeTactic: () => undefined, skillName: skillNameOf });
        assert.isTrue(body.includes('【奧義】'));
        assert.isTrue(body.includes('龍膽突破'));
        assert.isFalse(body.includes('zhao-yun-pierce'));
        assert.isTrue(body.includes('2 轉解鎖'));
    });

    suite.test('奧義提示對齊戰場：張苞型（無奧義槽、無主技能）仍顯示奧標記並列出通用奧義', () => {
        const g = general('g-zb', '張苞', { CAVALRY: 'B' });
        const { ctrl } = controllerFor([g]);
        assert.isTrue(ctrl.rosterStripCells()[0].ultimateCount > 0);
        const body = buildSortieSkillHintBody(sortieSkillHintOf(g), { tactics: new Map(), ultimates: new Map(), describeTactic: () => undefined, skillName: skillNameOf });
        assert.isTrue(body.includes('【奧義】'));
        assert.isTrue(body.includes('全軍突擊'));
        assert.isFalse(body.includes('沒有可用'));
    });

    suite.test('奧義提示對齊戰場：已轉生解鎖型只列解鎖奧義，未解鎖照舊標轉數', () => {
        const g = {
            ...general('g-ul', '甲', { PIKEMAN: 'A' }),
            skillId: 'zhao-yun-pierce',
            rebirthCount: 2,
            ultimateSlots: [
                { slot: 1, ultimateId: 'u1', unlockReincarnation: 1 },
                { slot: 2, ultimateId: 'u2', unlockReincarnation: 2 },
                { slot: 3, ultimateId: 'u3', unlockReincarnation: 3 },
            ],
        } as unknown as GeneralConfig;
        const ultimates = new Map<string, never>([
            ['u1', { id: 'u1', name: '天崩', battleSkillId: 'sk-u1' } as never],
            ['u2', { id: 'u2', name: '地裂', battleSkillId: null } as never],
            ['u3', { id: 'u3', name: '三才', battleSkillId: 'sk-u3' } as never],
        ]);
        const { ctrl } = controllerFor([g]);
        assert.isTrue(ctrl.rosterStripCells()[0].ultimateCount > 0);
        const body = buildSortieSkillHintBody(sortieSkillHintOf(g, ultimates), { tactics: new Map(), ultimates, describeTactic: () => undefined, skillName: skillNameOf });
        assert.isTrue(body.includes('天崩'));
        assert.isTrue(body.includes('地裂'));
        assert.isTrue(body.includes('三才（3 轉解鎖）'));
        assert.isFalse(body.includes('全軍突擊'));
        assert.isFalse(body.includes('龍膽突破'));
    });

    return suite;
}
