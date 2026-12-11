/**
 * AcademyWhimsy.test.ts — 學府怪答案與童言圖鑑（doc_spec_1500）TC-WHM-01～06
 */
import { assert, TestSuite } from './TestRunner';
import {
    applyWhimsyChoice, capBurstBonus, computeWhimsyTriggerP, configureAcademyWhimsy, consumeSecretHintBoost,
    createWhimsyState, evaluateWhimsyFactor, insightBurstBonus, isBurstRound, isFamilyTalkUnlocked, normalizeWhimsyConfig,
    resetAcademyWhimsy, rollWhimsyPaper, whimsyCollectionOwners, whimsyFirstCastTpCost, type AcademyWhimsyConfig, type WhimsyState,
} from '../assets/scripts/core/systems/nurture/AcademyWhimsy';
import { buildWhimsyPaperViewState } from '../assets/scripts/ui/core/AcademyWhimsyPaperView';
import * as fs from 'fs';
import * as path from 'path';

const CONFIG_PATH = path.resolve(__dirname, '../assets/resources/data/academy-whimsy-config.json');
const SEED = 'whimsy-test-world';

function near(expected: number, actual: number, eps: number, msg?: string): void {
    assert.isTrue(Math.abs(expected - actual) <= eps, msg ?? `期望約 ${expected}，實際 ${actual}`);
}
function loadRaw(): Record<string, unknown> {
    return JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8')) as Record<string, unknown>;
}
function withTrigger(patch: Record<string, unknown>): AcademyWhimsyConfig {
    const raw = loadRaw();
    return normalizeWhimsyConfig({ ...raw, trigger: { ...(raw.trigger as object), ...patch } });
}
function ctx(extra: Partial<{ mentorId: string; alreadyCollected: boolean }> = {}) {
    return { child: '小寶', mentorName: '教官', alreadyCollected: false, ...extra };
}

export function createAcademyWhimsySuite(): TestSuite {
    const suite = new TestSuite('AcademyWhimsy (doc_spec_1500)');
    const cfg = normalizeWhimsyConfig(loadRaw());

    suite.test('TC-WHM-01 設定 fail-fast：24 題每類 8 題；缺欄位或錯型別丟錯；玩家文字沒有紅線詞', () => {
        assert.equals(24, cfg.entries.length);
        for (const c of ['object', 'ambition', 'math'] as const) {
            assert.equals(8, cfg.entries.filter((e) => e.category === c).length, `${c} 應 8 題`);
        }
        const bad1 = loadRaw(); delete bad1.trigger;
        assert.throws(() => normalizeWhimsyConfig(bad1), '缺 trigger 應丟錯');
        const bad2 = loadRaw(); (bad2.trigger as Record<string, unknown>).pMax = 'x';
        assert.throws(() => normalizeWhimsyConfig(bad2), 'pMax 型別錯應丟錯');
        const bad3 = loadRaw();
        const es = bad3.entries as Record<string, unknown>[];
        es[1] = { ...es[1], id: es[0].id };
        assert.throws(() => normalizeWhimsyConfig(bad3), '題目 id 重複應丟錯');
        resetAcademyWhimsy();
        assert.throws(() => configureAcademyWhimsy({}), '空設定應丟錯');
        const texts = JSON.stringify([cfg.texts, cfg.entries, cfg.categories]);
        for (const word of ['AI', '系統', '血統', '遺傳']) assert.isFalse(texts.includes(word), `玩家文字不可含「${word}」`);
        assert.isTrue(cfg.texts.amiIntro.startsWith('阿米'), '引導官稱阿米');
        configureAcademyWhimsy(loadRaw());
    });

    suite.test('TC-WHM-02 觸發機率 P：底 0.15、自養 +0.08、共鳴每 20% +0.03（上限 +0.15）、夾 0.05～0.60', () => {
        near(0.15, computeWhimsyTriggerP({ selfRaised: false, maxResonancePct: 0 }, cfg), 1e-9);
        near(0.23, computeWhimsyTriggerP({ selfRaised: true, maxResonancePct: 19 }, cfg), 1e-9);
        near(0.26, computeWhimsyTriggerP({ selfRaised: true, maxResonancePct: 20 }, cfg), 1e-9);
        near(0.38, computeWhimsyTriggerP({ selfRaised: true, maxResonancePct: 100 }, cfg), 1e-9);
        near(0.30, computeWhimsyTriggerP({ selfRaised: false, maxResonancePct: 500 }, cfg), 1e-9, '共鳴加成上限 +0.15');
        near(0.6, computeWhimsyTriggerP({ selfRaised: true, maxResonancePct: 100 }, withTrigger({ base: 0.9 })), 1e-9);
        near(0.05, computeWhimsyTriggerP({ selfRaised: false, maxResonancePct: 0 }, withTrigger({ base: 0 })), 1e-9);
    });

    suite.test('TC-WHM-03 擲骰確定性：同輸入同結果（讀檔不重抽）、只在考核回合、不重複自己的題、頻率貼近 P', () => {
        const base = { worldSeed: SEED, childId: 'child-a', incarnation: 1, selfRaised: true, maxResonancePct: 40 };
        const s0 = createWhimsyState();
        const a = rollWhimsyPaper({ ...base, round: 12 }, s0, cfg);
        const b = rollWhimsyPaper({ ...base, round: 12 }, s0, cfg);
        assert.equals(JSON.stringify(a), JSON.stringify(b), '同輸入結果必須相同');
        assert.isFalse(rollWhimsyPaper({ ...base, round: 7 }, s0, cfg).triggered, '非考核回合不觸發');
        let hits = 0;
        const N = 2000;
        for (let i = 0; i < N; i++) {
            if (rollWhimsyPaper({ ...base, childId: `c${i}`, round: 6 }, s0, cfg).triggered) hits++;
        }
        const p = computeWhimsyTriggerP(base, cfg);
        assert.isTrue(Math.abs(hits / N - p) < 0.04, `頻率 ${hits / N} 應接近 ${p}`);
        // 已答過的題不再抽；已處理的回合不再擲
        const always = withTrigger({ base: 0.6, pMax: 0.6 });
        let state: WhimsyState = createWhimsyState();
        const seen = new Set<string>();
        for (const round of [6, 12, 18, 24, 30]) {
            const r = rollWhimsyPaper({ ...base, childId: 'child-z', round }, state, always);
            if (!r.triggered) continue;
            assert.isFalse(seen.has(r.entry!.id), '同一孩子不抽到重複題');
            seen.add(r.entry!.id);
            state = applyWhimsyChoice(state, r.entry!, round, 'keep', ctx(), always).state;
            assert.isFalse(rollWhimsyPaper({ ...base, childId: 'child-z', round }, state, always).triggered, '已處理的回合不再擲');
        }
        assert.isTrue(seen.size >= 1, '機率 0.6 下五個節點至少該出一份');
    });

    suite.test('TC-WHM-04 二選一：斥為胡言學業 +3；默默收下情誼 +3＋奧義權重（有上限）；智者專屬台詞；重複題轉學業經驗；兩者皆收錄', () => {
        const e = cfg.entries[0];
        const scold = applyWhimsyChoice(createWhimsyState(), e, 6, 'scold', ctx(), cfg);
        assert.equals(3, scold.effects.academicExp);
        assert.equals(0, scold.effects.mentorBond);
        assert.equals(0, scold.state.keptCount);
        assert.equals(e.id, scold.effects.collectionUnlock!.entryId, '斥責仍收錄');
        const keep = applyWhimsyChoice(createWhimsyState(), e, 6, 'keep', ctx(), cfg);
        assert.equals(3, keep.effects.mentorBond);
        assert.equals(10, keep.state.secretHintBoost);
        assert.equals(1, keep.state.keptCount);
        assert.equals(e.id, keep.effects.collectionUnlock!.entryId, '收下也收錄');
        const sage = applyWhimsyChoice(createWhimsyState(), e, 6, 'keep', ctx({ mentorId: 'zhuge-liang' }), cfg);
        assert.isTrue(sage.effects.line.startsWith('諸葛亮'), '諸葛亮專屬台詞');
        const normal = applyWhimsyChoice(createWhimsyState(), e, 6, 'keep', ctx({ mentorId: 'someone-else' }), cfg);
        assert.isFalse(normal.effects.line.startsWith('諸葛亮'));
        const dup = applyWhimsyChoice(createWhimsyState(), e, 6, 'scold', ctx({ alreadyCollected: true }), cfg);
        assert.equals(null, dup.effects.collectionUnlock, '重複題不再解鎖');
        assert.equals(5, dup.effects.academicExp, '重複題多轉 2 點學業經驗');
        let st = keep.state;
        st = applyWhimsyChoice(st, cfg.entries[1], 12, 'keep', ctx(), cfg).state;
        st = applyWhimsyChoice(st, cfg.entries[2], 18, 'keep', ctx(), cfg).state;
        assert.equals(20, st.secretHintBoost, '奧義權重加成上限 20');
        const used = consumeSecretHintBoost(st);
        assert.equals(20, used.boost);
        assert.equals(undefined, used.state.secretHintBoost, '爆發後清零');
        assert.throws(() => applyWhimsyChoice(keep.state, e, 6, 'keep', ctx(), cfg), '同回合不可重複處理');
        assert.lengthEquals(3, whimsyCollectionOwners(['f', 'm'], ['m', 't']), '父母＋傳承師去重');
    });

    suite.test('TC-WHM-05 爆發加成：靈光乍現每份 +3%（上限 6%，只算該學年）；與相性、生活白因子合計受總上限', () => {
        const mk = (rounds: number[]): WhimsyState => ({
            answers: rounds.map((r, i) => ({ entryId: `e${i}`, round: r, choice: 'keep' as const })), keptCount: rounds.length, factorUnlocked: false,
        });
        const B = cfg.burstRounds[0];
        near(0, insightBurstBonus(mk([]), B, cfg), 1e-9);
        near(0.03, insightBurstBonus(mk([6]), B, cfg), 1e-9);
        near(0.06, insightBurstBonus(mk([6, 12]), B, cfg), 1e-9);
        near(0.06, insightBurstBonus(mk([1, 2, 3, 4]), B, cfg), 1e-9, '上限 6%');
        near(0.06, insightBurstBonus(mk([6, 18]), B, cfg), 1e-9, '第一學年兩份怪考卷都算');
        near(0, insightBurstBonus(mk([B]), B, cfg), 1e-9, '爆發當回合的考卷不計');
        const r1 = capBurstBonus({ compat: 0.20, insight: 0.06, life: 0.05 }, cfg);
        near(0.25, r1.bonus, 1e-9, '全部加成合計上限 0.25');
        assert.isTrue(r1.capped);
        const r2 = capBurstBonus({ compat: 0.05, insight: 0.03, life: 0 }, cfg);
        near(0.08, r2.bonus, 1e-9);
        assert.isFalse(r2.capped);
        near(-0.07, capBurstBonus({ compat: -0.1, insight: 0.03, life: 0 }, cfg).bonus, 1e-9, '負相性照扣');
    });

    suite.test('TC-WHM-06 畢業異想白因子、家族密談、彈窗排布與存檔來回', () => {
        const mk = (n: number): WhimsyState => ({
            answers: Array.from({ length: n }, (_, i) => ({ entryId: `e${i}`, round: 6 * (i + 1), choice: 'scold' as const })), keptCount: 0, factorUnlocked: false,
        });
        assert.equals(null, evaluateWhimsyFactor(mk(1), 2, 'c', cfg).factor, '只有 1 份不解鎖');
        assert.equals(null, evaluateWhimsyFactor(mk(3), 1, 'c', cfg).factor, '命紋未到第二段不解鎖');
        const ok = evaluateWhimsyFactor(mk(2), 2, 'child-a', cfg);
        assert.equals('whimsy_thought', ok.factor!.key);
        assert.equals(1, ok.factor!.stars);
        assert.equals(3, whimsyFirstCastTpCost(4, cfg), '異想：首次施放戰法 TP −1');
        assert.equals(1, whimsyFirstCastTpCost(1, cfg), '最低 1 點');
        assert.equals('firstCastTpCut', cfg.whimsyFactor.battleEffect.kind);
        assert.equals('white', ok.factor!.color);
        assert.isTrue(ok.state.factorUnlocked);
        assert.equals(null, evaluateWhimsyFactor(ok.state, 3, 'child-a', cfg).factor, '只解鎖一次');
        assert.isTrue(isFamilyTalkUnlocked({ collectedCount: 15, isSecondGen: true, graduationGrade: 'B' }, cfg));
        assert.isFalse(isFamilyTalkUnlocked({ collectedCount: 14, isSecondGen: true, graduationGrade: 'S' }, cfg), '圖鑑未達 60%（24 題的 60% 為 14.4）');
        assert.isFalse(isFamilyTalkUnlocked({ collectedCount: 15, isSecondGen: true, graduationGrade: 'C' }, cfg), '第二代未成材');
        assert.isFalse(isFamilyTalkUnlocked({ collectedCount: 15, isSecondGen: false, graduationGrade: 'S' }, cfg), '非第二代');
        const view = buildWhimsyPaperViewState(cfg.entries.find((e) => e.category === 'ambition')!, cfg);
        for (const r of [view.panel, ...view.buttons.map((b) => b.rect)]) {
            assert.isTrue(r.cx - r.w / 2 >= 0 && r.cx + r.w / 2 <= 1 && r.cy - r.h / 2 >= 0 && r.cy + r.h / 2 <= 1, '矩形需落在 0～1 內');
        }
        assert.equals(2, view.buttons.length);
        assert.equals('古怪志向', view.categoryLabel);
        const saved = applyWhimsyChoice(createWhimsyState(), cfg.entries[0], 6, 'keep', ctx(), cfg).state;
        assert.equals(JSON.stringify(saved), JSON.stringify(JSON.parse(JSON.stringify(saved))));
    });

    suite.test('TC-WHM-07 司馬徽：學府專屬 NPC 導師（只在學府、不入名冊、無戰鬥數值）；有智者台詞；不在 generals.json；設定違規 fail-fast', () => {
        assert.lengthEquals(1, cfg.academyNpcs);
        const npc = cfg.academyNpcs[0];
        assert.equals('sima-hui', npc.id);
        assert.equals('司馬徽', npc.name);
        assert.equals('水鏡先生', npc.title);
        assert.isTrue(npc.academyOnly);
        assert.isFalse(npc.inRoster);
        assert.isTrue(cfg.sageMentors.includes('sima-hui'), '列入智者清單');
        const e = cfg.entries[0];
        const sage = applyWhimsyChoice(createWhimsyState(), e, 6, 'keep', ctx({ mentorId: 'sima-hui' }), cfg);
        assert.isTrue(sage.effects.line.startsWith('司馬徽'), '司馬徽專屬台詞');
        assert.equals(3, sage.effects.mentorBond);
        const generals = fs.readFileSync(path.resolve(__dirname, '../assets/resources/data/generals.json'), 'utf8');
        assert.isFalse(generals.includes('"sima-hui"'), '不可加進 generals.json');
        const raw = loadRaw();
        const bad1 = { ...raw, academyNpcs: [{ ...npc, inRoster: true }] };
        assert.throws(() => normalizeWhimsyConfig(bad1), 'inRoster 必須 false');
        const bad2 = { ...raw, academyNpcs: [{ ...npc, hp: 800 }] };
        assert.throws(() => normalizeWhimsyConfig(bad2), '不可有戰鬥數值');
        const bad3 = { ...raw, sageMentors: (raw.sageMentors as string[]).filter((x) => x !== 'sima-hui') };
        assert.throws(() => normalizeWhimsyConfig(bad3), 'NPC 必須列在 sageMentors');
        const bad4 = { ...raw }; delete bad4.academyNpcs;
        assert.throws(() => normalizeWhimsyConfig(bad4), '缺 academyNpcs');
    });

    suite.test('TC-WHM-08 兩學年制：每年 18 回合；傳承爆發只在第二學年開春（第 19 回合）一次；第一學年不爆發；設定違規 fail-fast', () => {
        assert.equals(18, cfg.yearLength, '每年 18 回合');
        assert.equals(1, cfg.burstRounds.length, '兩學年共一次爆發');
        assert.equals(19, cfg.burstRounds[0], '第二學年開春第 19 回合');
        assert.isTrue(isBurstRound(19, cfg));
        assert.isFalse(isBurstRound(13, cfg), '舊三學年時點 13 已不是爆發回合');
        assert.isFalse(isBurstRound(25, cfg), '舊三學年時點 25 已不是爆發回合');
        const raw = loadRaw();
        assert.throws(() => normalizeWhimsyConfig({ ...raw, burstRounds: [13, 25] }), '舊 13／25 非開春回合應丟錯');
        assert.throws(() => normalizeWhimsyConfig({ ...raw, burstRounds: [] }), '空爆發清單應丟錯');
        assert.throws(() => normalizeWhimsyConfig({ ...raw, burstRounds: [1] }), '第一學年不得爆發');
        assert.throws(() => normalizeWhimsyConfig({ ...raw, burstRounds: [7] }), '非學年開春應丟錯');
    });

    suite.test('TC-WHM-09 童言四語系：每題的 paper／adult 在 zh-TW／zh-CN／en／ja 分檔都有且非空；zh-TW 與設定檔一致', () => {
        const langs = ['zh-TW', 'zh-CN', 'en', 'ja'] as const;
        const dicts = langs.map((l) => ({
            lang: l,
            map: JSON.parse(fs.readFileSync(path.resolve(__dirname, `../assets/resources/i18n/parts/WHIMSY.${l}.json`), 'utf8')) as Record<string, string>,
        }));
        for (const e of cfg.entries) {
            for (const { lang, map } of dicts) {
                for (const field of ['paper', 'adult'] as const) {
                    const key = `ui.academy_whimsy.entry.${e.id}.${field}`;
                    assert.isTrue(typeof map[key] === 'string' && map[key].trim().length > 0, `${lang} 缺 ${key}`);
                }
            }
            const zh = dicts[0].map;
            assert.equals(e.paper, zh[`ui.academy_whimsy.entry.${e.id}.paper`], `${e.id} zh-TW paper 應與設定檔一致`);
            assert.equals(e.adult, zh[`ui.academy_whimsy.entry.${e.id}.adult`], `${e.id} zh-TW adult 應與設定檔一致`);
        }
    });

    return suite;
}
