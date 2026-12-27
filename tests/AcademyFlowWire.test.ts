/**
 * AcademyFlowWire.test.ts — 學府修業畫面接線（PROG-2-11350，flowwire）
 *
 * 涵蓋：紀事內文白話（不外露內部鍵名）、天賦覺醒結算行、阿米第一年導覽（顯示、知道了、略過、
 * 落盤失敗還原、舊存檔相容）。
 */
import { assert, TestSuite } from './TestRunner';
import { sessionClickers } from './AcademySessionClickers';
import { AcademyFlowController, type AcademyChildLike, type AcademyFlowDeps } from '../assets/scripts/ui/core/AcademyFlowController';
import { settleText, type AcademyFlowViewState } from '../assets/scripts/ui/core/AcademyFlowView';
import { standaloneAcademyRig } from './AcademyApiRig';
import { isAcademyRecordActive, normalizeAcademyRecord, type AcademyRecordPort, type PersistedAcademyRecord } from '../assets/scripts/core/services/GameAcademySaveStore';
import { GameClock } from '../assets/scripts/core/systems/GameClock';
import type { AcademyStateSnapshot } from '../assets/scripts/core/systems/nurture/AcademyTypes';

class FakePort implements AcademyRecordPort {
    record: PersistedAcademyRecord | null = null;
    readonly gameTime = new GameClock().state;
    getAcademyRecord(): PersistedAcademyRecord | null { return this.record; }
    setAcademyRecord(record: PersistedAcademyRecord | null): void { this.record = record; }
}

interface FakeHost { node: { active: boolean }; last: AcademyFlowViewState | null }

async function harness(extra: Partial<AcademyFlowDeps<FakeHost>> = {}): Promise<{ ctrl: AcademyFlowController<FakeHost>; port: FakePort; session: FakeHost; clickers: Record<string, () => void>; fail: { on: boolean } }> {
    const port = new FakePort();
    const rig = standaloneAcademyRig(port);
    const enroll: FakeHost = { node: { active: true }, last: null };
    const session: FakeHost = { node: { active: true }, last: null };
    const clickers: Record<string, () => void> = {};
    const roster: AcademyChildLike[] = [{ id: 'c1', name: '少主', age: 16, fate: { choice: 'accept' }, str: 30, lea: 30, int: 30, pol: 30, cha: 30 }];
    let tokens = 1;
    const deps: AcademyFlowDeps<FakeHost> = {
        mountEnrollHost: async (b) => { b.forEach((x) => { clickers[x.buttonId] = x.handler; }); return enroll; },
        renderSession: (view) => { session.last = view; session.node.active = true; },
        onSessionClosed: () => { session.node.active = false; },
        tacticName: (id) => (id === 'TACA_01' ? '識人慧眼' : undefined),
        apply: (host, view) => { host.last = view; },
        bringToFront: (host) => { host.node.active = true; },
        lookup: () => (key: string) => key,
        toast: () => undefined,
        roster: () => roster,
        nurtureBlockReasons: () => [],
        loadMentorCards: async () => [],
        lockedMentorIds: () => [],
        tokensLeft: () => tokens,
        consumeToken: () => { if (tokens <= 0) return false; tokens -= 1; return true; },
        refundToken: () => { tokens += 1; },
        clanUuid: () => 'clan-test',
        clanPrestigeTier: () => 0,
        admissionTurn: () => 0,
        api: rig.api,
        isActive: () => isAcademyRecordActive(port.record),
    };
    const ctrl = new AcademyFlowController<FakeHost>({ ...deps, ...extra });
    await ctrl.mount();
    Object.assign(clickers, sessionClickers(ctrl));
    await ctrl.openEnroll();
    await ctrl.enroll();
    return { ctrl, port, session, clickers, fail: rig.fail };
}

/** 把已確認的紀錄改成「上一步沒確認」：before 是前一步、committed 帶上改動，重進畫面時由 recover 帶回結算 */
async function reopenAsUnconfirmed(h: Awaited<ReturnType<typeof harness>>, mutate: (committed: AcademyStateSnapshot) => void): Promise<void> {
    const rec = h.port.record!;
    const before = JSON.parse(JSON.stringify(rec.committed)) as AcademyStateSnapshot;
    const committed = JSON.parse(JSON.stringify(rec.committed)) as AcademyStateSnapshot;
    mutate(committed);
    h.port.record = { ...rec, committed, before, action: { actionType: 'TRAIN', targetStat: 'int' }, acknowledged: false };
    await h.ctrl.openFromMenu();
}

export function createAcademyFlowWireSuite(): TestSuite {
    const suite = new TestSuite('AcademyFlowWire (學府修業畫面接線 PROG-2-11350)');

    suite.test('師承共鳴加成：有加成時結算增量下方顯示實際百分比；沒有加成就不顯示', () => {
        const base = { turn: 1, gains: [{ key: 'str' as const, delta: 37 }], energyBefore: 100, energyAfter: 80, recovered: false, crashWarning: 0, pointsBefore: 20, pointsAfter: 21, hintsGained: [], chronicles: [] };
        const withBonus = settleText((k) => k, { ...base, mentorBonusPct: 86 });
        assert.isTrue(withBonus.indexOf('含師承共鳴加成 +86%') >= 0, withBonus);
        const lines = withBonus.split('\n');
        const gainIdx = lines.findIndex((l) => l.indexOf('+37') >= 0);
        assert.equals('含師承共鳴加成 +86%', lines[gainIdx + 1], withBonus);
        const noBonus = settleText((k) => k, base);
        assert.equals(false, /師承共鳴/.test(noBonus), noBonus);
    });

    suite.test('紀事白話：結算畫面的紀事帶內文，內部鍵名、戰法 id、方針 id 都換成中文', async () => {
        const h = await harness();
        await reopenAsUnconfirmed(h, (s) => {
            s.chronicles.push({ turn: 1, title: '期中先祖遺風覺醒', description: 'LEA +3、適性提升(terrain:water)', highlightScore: 2 });
            s.chronicles.push({ turn: 1, title: '師承提示', description: '獲得提示 TACA_01（Lv 2）', highlightScore: 1 });
        });
        const log = h.session.last!.texts.acSessLog;
        assert.isTrue(log.indexOf('統率 +3、適性提升(水域地形)') >= 0, log);
        assert.isTrue(log.indexOf('師承提示 識人慧眼（Lv 2）') >= 0, log);
        assert.equals(false, /terrain|TACA_|LEA/.test(log), log);
    });

    suite.test('紀事白話：沒有戰法名時換成通用文字、訓練失敗的小寫屬性與期中方針也換名', () => {
        const text = settleText((k) => k, {
            turn: 3, gains: [], energyBefore: 50, energyAfter: 40, recovered: false, crashWarning: 0, pointsBefore: 0, pointsAfter: 0, hintsGained: [],
            chronicles: [
                { title: '訓練失敗', turn: 3, description: 'int 本回合訓練失敗，沒有增益' },
                { title: '期中考評', turn: 3, description: '選定方針 BALANCE' },
            ],
        });
        assert.isTrue(text.indexOf('智力 本回合訓練失敗') >= 0, text);
        assert.isTrue(text.indexOf('選定方針 補強均衡') >= 0, text);
        const noName = settleText((k) => k, {
            turn: 3, gains: [], energyBefore: 50, energyAfter: 40, recovered: false, crashWarning: 0, pointsBefore: 0, pointsAfter: 0, hintsGained: [],
            chronicles: [{ title: '師承提示', turn: 3, description: '獲得提示 TACA_99（Lv 1）' }],
        });
        assert.equals(false, noName.indexOf('TACA_99') >= 0, noName);
    });

    suite.test('舊紀事沒有內文：只顯示標題，行為與接線前相同', () => {
        const text = settleText((k) => k, {
            turn: 1, gains: [], energyBefore: 50, energyAfter: 40, recovered: false, crashWarning: 0, pointsBefore: 0, pointsAfter: 0, hintsGained: [],
            chronicles: [{ title: '大考結業', turn: 1 }],
        });
        assert.isTrue(text.indexOf('紀事：大考結業（1）') >= 0, text);
    });

    suite.test('天賦覺醒：這一步剛覺醒才多一行；已覺醒的後續回合不重複', async () => {
        const h = await harness();
        await reopenAsUnconfirmed(h, (s) => {
            s.talentAwakenEffect = { turn: 1, stat: 'int', statDelta: 2, skillPoints: 5, trainGainPct: 105 };
        });
        assert.isTrue(h.session.last!.texts.acSessLog.indexOf('天賦覺醒！主修智力，學識點 +5，之後訓練收益提高 5%') >= 0, h.session.last!.texts.acSessLog);
        // 前一步已有效果 → 不再顯示
        const h2 = await harness();
        const rec = h2.port.record!;
        const effect = { turn: 1, stat: 'int' as const, statDelta: 2, skillPoints: 5, trainGainPct: 105 };
        rec.committed.talentAwakenEffect = effect;
        await reopenAsUnconfirmed(h2, (s) => { s.talentAwakenEffect = effect; });
        assert.equals(false, h2.session.last!.texts.acSessLog.indexOf('天賦覺醒') >= 0);
    });

    suite.test('第一次入學：歡迎改放台詞列、不開導覽框；之後的步驟照舊', async () => {
        const h = await harness({ firstAdmission: () => true });
        const v = h.session.last!;
        assert.equals(false, v.actives.acGuideBox);
        assert.equals('welcome', (h.port.record!.committed.academyGuide?.seenStepIds ?? []).join(','));
        assert.isTrue(v.texts.acSessLog.indexOf('我是阿米') >= 0 || Object.values(v.texts).some((t) => t.indexOf('我是阿米') >= 0), '台詞列看得到阿米的歡迎');
    });

    suite.test('阿米導覽：入學第 1 回合顯示歡迎，按「知道了」記進存檔並收起；下一步等到第 2 回合', async () => {
        const h = await harness();
        const v = h.session.last!;
        assert.isTrue(v.actives.acGuideBox);
        assert.equals('阿米：歡迎來到學府', v.texts.acGuideTitle);
        assert.isTrue(v.actives.acGuideFace === true, '導覽框左側有阿米頭像章');
        assert.equals('阿米', v.texts.acGuideFaceName);
        assert.isTrue(v.texts.acGuideBody.indexOf('我是阿米') >= 0);
        assert.equals('知道了', v.texts.acGuideOkLabel);
        assert.equals('略過導覽', v.texts.acGuideSkipLabel);
        h.clickers.btnAcGuideOk();
        await new Promise((r) => setTimeout(r, 0));
        await new Promise((r) => setTimeout(r, 0));
        assert.equals('welcome', (h.port.record!.committed.academyGuide?.seenStepIds ?? []).join(','));
        assert.equals(false, h.session.last!.actives.acGuideBox);
        // 第 2 回合：打完一回合確認後出現「訓練的方法」
        await h.ctrl.act({ actionType: 'TRAIN', targetStat: 'int' });
        assert.equals(false, h.session.last!.actives.acGuideBox, '結算中不插話');
        await h.ctrl.confirm();
        assert.isTrue(h.session.last!.actives.acGuideBox);
        assert.equals('阿米：訓練的方法', h.session.last!.texts.acGuideTitle);
    });

    suite.test('重看導覽入口：略過後按「重看導覽」，導覽框回來、略過狀態清掉；導覽框開著時入口不顯示', async () => {
        const h = await harness();
        assert.isFalse(h.session.last!.actives.btnAcGuideReplay === true, '導覽框開著時不顯示入口');
        h.clickers.btnAcGuideSkip();
        await new Promise((r) => setTimeout(r, 0));
        h.clickers.btnAcGuideSkip();
        await new Promise((r) => setTimeout(r, 0));
        await new Promise((r) => setTimeout(r, 0));
        assert.isTrue(h.port.record!.committed.academyGuide?.skipped === true);
        assert.isTrue(h.session.last!.actives.btnAcGuideReplay === true && h.session.last!.enabled.btnAcGuideReplay === true, '略過後顯示入口');
        assert.equals('ui.academy.flow.guide.replay', h.session.last!.texts.acGuideReplayLabel);
        h.clickers.btnAcGuideReplay();
        await new Promise((r) => setTimeout(r, 0));
        await new Promise((r) => setTimeout(r, 0));
        assert.isTrue(h.session.last!.actives.acGuideBox, '重看後導覽框回來');
        assert.isTrue(h.port.record!.committed.academyGuide?.skipped !== true);
    });

    suite.test('阿米導覽：略過後存檔記 skipped，之後回合都不再出現', async () => {
        const h = await harness();
        h.clickers.btnAcGuideSkip();
        await new Promise((r) => setTimeout(r, 0));
        assert.isTrue(h.port.record!.committed.academyGuide?.skipped !== true, '第一下只是詢問，還沒略過');
        assert.equals('ui.academy.flow.guide.skipConfirm', h.session.last!.texts.acGuideSkipLabel, '鈕上文字變成確認');
        h.clickers.btnAcGuideSkip();
        await new Promise((r) => setTimeout(r, 0));
        await new Promise((r) => setTimeout(r, 0));
        assert.isTrue(h.port.record!.committed.academyGuide?.skipped === true);
        for (let i = 0; i < 3; i++) {
            await h.ctrl.act({ actionType: 'TRAIN', targetStat: 'int' });
            await h.ctrl.confirm();
            assert.equals(false, h.session.last!.actives.acGuideBox);
        }
    });

    suite.test('阿米導覽：知道了落盤失敗不跳存檔失敗、不還原，導覽框照常收起；下次存檔補寫', async () => {
        const h = await harness();
        h.fail.on = true;
        await h.ctrl.dismissGuide(false);
        assert.isFalse(h.session.last!.actives.acGuideBox, '導覽框照常收起');
        assert.equals('', h.session.last!.texts.acSessNotice, '不顯示存檔失敗通知');
        assert.equals(0, (h.port.record!.committed.academyGuide?.seenStepIds ?? []).length, '這次沒存進去');
        h.fail.on = false;
        await h.ctrl.act({ actionType: 'TRAIN', targetStat: 'int' });
        assert.equals('welcome', (h.port.record!.committed.academyGuide?.seenStepIds ?? []).join(','), '下次存檔補上');
    });

    suite.test('阿米導覽：舊存檔沒有欄位或欄位壞掉，讀檔不失敗、從第一步開始', async () => {
        const h = await harness();
        const rec = h.port.record!;
        assert.isTrue(rec.committed.academyGuide === undefined);
        const broken = JSON.parse(JSON.stringify(rec)) as PersistedAcademyRecord;
        (broken.committed as unknown as Record<string, unknown>).academyGuide = 'oops';
        const normalized = normalizeAcademyRecord(broken, rec.frozenGameTime);
        assert.isTrue(normalized !== null);
        assert.equals(0, normalized!.committed.academyGuide?.seenStepIds.length);
        assert.equals(false, normalized!.committed.academyGuide?.skipped);
    });

    suite.test('阿米導覽：按知道了會取消略過確認；略過後可重看，導覽與高亮進度都回到新遊戲', async () => {
        const h = await harness();
        h.clickers.btnAcGuideSkip();
        await new Promise((r) => setTimeout(r, 0));
        await h.ctrl.dismissGuide(false);
        await h.ctrl.act({ actionType: 'TRAIN', targetStat: 'int' });
        await h.ctrl.confirm();
        if (h.session.last!.actives.acGuideBox) assert.isTrue(h.session.last!.texts.acGuideSkipLabel !== 'ui.academy.flow.guide.skipConfirm', '新的一步不帶著確認狀態');
        await h.ctrl.dismissGuide(true);
        assert.isTrue(h.port.record!.committed.academyGuide?.skipped === true);
        assert.isTrue(await h.ctrl.replayGuide());
        const g = h.port.record!.committed.academyGuide;
        assert.isTrue(g?.skipped === false && (g?.seenStepIds ?? []).length === 0, '導覽進度清空');
        assert.equals(0, (h.port.record as unknown as { onboardingDone: string[] }).onboardingDone.length, '新手高亮進度清空');
        assert.isTrue(h.session.last!.actives.acGuideBox, '重看後導覽框回來');
    });

    suite.test('導覽框：按「知道了」後同一回合不連彈第二個框', async () => {
        const h = await harness();
        assert.isTrue(h.session.last!.actives.acGuideBox);
        await h.ctrl.dismissGuide(false);
        assert.isFalse(h.session.last!.actives.acGuideBox, '按完同回合不再彈');
    });

    suite.test('新手高亮：同一步驟只催 hintMaxTurns 回合，不照做就換下一步', async () => {
        const h = await harness();
        const seen: Array<string | null> = [];
        for (let i = 0; i < 8; i++) {
            while (h.session.last!.actives.acGuideBox) await h.ctrl.dismissGuide(false); // 彈窗開著時高亮會收起，先按知道了
            seen.push(h.session.last!.highlight ?? null);
            await h.ctrl.act({ actionType: 'TRAIN', targetStat: 'int' });
            await h.ctrl.confirm();
        }
        const longestRun = seen.reduce((best, id, idx) => {
            if (id === null) return best;
            let n = 1;
            while (idx + n < seen.length && seen[idx + n] === id) n += 1;
            return Math.max(best, n);
        }, 0);
        assert.isTrue(longestRun <= 3, '同一個框最多連續提示 3 回合：' + JSON.stringify(seen));
        assert.isTrue(new Set(seen.filter((x) => x !== null)).size >= 2, '有換到下一步：' + JSON.stringify(seen));
    });

    return suite;
}
