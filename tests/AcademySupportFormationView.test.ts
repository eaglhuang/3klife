/**
 * AcademySupportFormationView — 入學前支援編組畫面（清單、編組、借用格、確定鈕、版面與語系對照）
 *
 * 涵蓋：自有卡點選放入／取下、借用候選可借才能選且同卡取下、編組不合法時確定鈕不回呼、
 * 借用與自有重複要擋、畫面文字含後備字與原因字、版面每個節點 id 都存在、skin 槽齊全、
 * 四語系分檔齊全、畫面不出現「AI」「系統」字樣。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import {
    ACADEMY_SUPPORT_BORROW_ROWS,
    ACADEMY_SUPPORT_FORMATION_FALLBACK_ZH_TW,
    ACADEMY_SUPPORT_OWN_ROWS,
    ACADEMY_SUPPORT_OWN_SLOTS,
    applyAcademySupportBorrowClear,
    applyAcademySupportBorrowPick,
    applyAcademySupportOwnPick,
    applyAcademySupportSlotClear,
    academySupportFormationView,
    buildAcademySupportFormationModel,
    seedAcademySupportOwn,
    createEmptyAcademySupportFormation,
    pickAcademySupportConfirm,
    type AcademySupportFormationInput,
    type AcademySupportFormationState,
} from '../assets/scripts/ui/core/AcademySupportFormationView';
import {
    commitBorrow,
    createEmptyAcademyBorrowLedger,
    normalizeAcademyBorrowRules,
    type BorrowableGeneralSnapshot,
} from '../assets/scripts/core/systems/nurture/AcademyBorrowedSupport';
import { normalizeAcademyBorrowGroupRules } from '../assets/scripts/core/systems/nurture/AcademyBorrowCandidates';
import { MENTOR_DECK_SIZE } from '../assets/scripts/core/systems/MentorDeck';

const RES = path.resolve(__dirname, '../assets/resources');
const SPEC = path.join(RES, 'ui-spec');
const ME = 'P_ME';
const RAW_RULES: unknown = JSON.parse(fs.readFileSync(path.join(RES, 'data/academy-borrow-rules.json'), 'utf8'));

interface LayoutNode {
    name?: string;
    id?: string;
    skinSlot?: string;
    styleSlot?: string;
    children?: LayoutNode[];
}

function readJson<T>(file: string): T {
    return JSON.parse(fs.readFileSync(file, 'utf8')) as T;
}

function layoutNodes(): LayoutNode[] {
    const out: LayoutNode[] = [];
    const walk = (n: LayoutNode): void => {
        out.push(n);
        for (const c of n.children ?? []) walk(c);
    };
    walk(readJson<{ root: LayoutNode }>(path.join(SPEC, 'layouts/academy-support-formation-main.json')).root);
    return out;
}

const identity = (key: string): string => key;

function snap(ownerId: string, generalId: string, bond: number): BorrowableGeneralSnapshot {
    return { ownerId, generalId, displayName: `借-${generalId}`, bond };
}

function input(
    snapshots: BorrowableGeneralSnapshot[],
    turn = 1,
): AcademySupportFormationInput {
    return {
        ownCandidates: [
            { generalId: 'G_OWN1', displayName: '自有甲' },
            { generalId: 'G_OWN2', displayName: '自有乙' },
        ],
        snapshots,
        ledger: createEmptyAcademyBorrowLedger(),
        rules: normalizeAcademyBorrowRules(RAW_RULES),
        groupRules: normalizeAcademyBorrowGroupRules(RAW_RULES),
        borrowerId: ME,
        turn,
    };
}

export function createAcademySupportFormationViewSuite(): TestSuite {
    const suite = new TestSuite('AcademySupportFormationView');

    suite.test('空編組：自有 5 格全空、確定可按（最少上榜數為 0）、無借用', () => {
        const model = buildAcademySupportFormationModel(input([]), createEmptyAcademySupportFormation());
        assert.equals(MENTOR_DECK_SIZE, ACADEMY_SUPPORT_OWN_SLOTS, '自有格數與引擎一致');
        assert.equals(ACADEMY_SUPPORT_OWN_SLOTS, model.slotNames.length);
        assert.isTrue(model.slotNames.every((n) => n === null));
        assert.isTrue(model.canConfirm);
        assert.equals(null, model.borrowedName);
    });

    suite.test('自有卡點選：第一次放進第一個空格、再點取下；格滿後不再放入', () => {
        let s: AcademySupportFormationState = createEmptyAcademySupportFormation();
        s = applyAcademySupportOwnPick(s, 'G_OWN1');
        assert.equals('G_OWN1', s.ownSlots[0]);
        s = applyAcademySupportOwnPick(s, 'G_OWN2');
        assert.equals('G_OWN2', s.ownSlots[1]);
        s = applyAcademySupportOwnPick(s, 'G_OWN1');
        assert.equals(null, s.ownSlots[0], '再點一次取下');
        const full: AcademySupportFormationState = { ...s, ownSlots: ['A', 'B', 'C', 'D', 'E'] };
        assert.equals(full, applyAcademySupportOwnPick(full, 'X'), '格滿不變');
    });

    suite.test('借用候選：可借的才能選，同一張再點取下；不能借的不動', () => {
        const snaps = [snap('P_A', 'G_A', 2), snap('P_B', 'G_B', 1)];
        const base = createEmptyAcademySupportFormation();
        const model = buildAcademySupportFormationModel(input(snaps), base);
        const ck = model.borrowCandidates[0].cardKey;
        const picked = applyAcademySupportBorrowPick(base, model, ck);
        assert.equals(ck, picked.borrowedCardKey);
        const model2 = buildAcademySupportFormationModel(input(snaps), picked);
        assert.isTrue(model2.borrowRows[0].selected, '已借列標示選中');
        assert.equals(null, applyAcademySupportBorrowPick(picked, model2, ck).borrowedCardKey, '同卡取下');
        const selfCard = snap(ME, 'G_SELF', 3);
        const m3 = buildAcademySupportFormationModel(input([selfCard]), base);
        assert.equals(base, applyAcademySupportBorrowPick(base, m3, `borrowed:${ME}:G_SELF`), '不能借自己，狀態不變');
    });

    suite.test('借用與自有重複：候選列即標不可借，點選無效；強制帶入時驗證仍擋下', () => {
        const snaps = [snap('P_A', 'G_OWN1', 2)];
        let s = applyAcademySupportOwnPick(createEmptyAcademySupportFormation(), 'G_OWN1');
        const model0 = buildAcademySupportFormationModel(input(snaps), s);
        const row = model0.borrowCandidates[0];
        assert.equals(false, row.canBorrow, '與自有編組重複的候選應不可借');
        assert.isTrue(row.alreadyInGroup, '應標示已在編組中');
        s = applyAcademySupportBorrowPick(s, model0, row.cardKey);
        assert.equals(null, s.borrowedCardKey, '不可借的候選點選後不應被帶入');
        s = { ...s, borrowedCardKey: row.cardKey, borrowedGeneralId: row.generalId };
        const model = buildAcademySupportFormationModel(input(snaps), s);
        assert.isTrue(model.validation.errors.indexOf('DUPLICATE_GENERAL') >= 0, '偵測重複');
        assert.isTrue(!model.canConfirm);
        const view = academySupportFormationView(model, identity);
        assert.equals(false, view.enabled.supportFormationConfirm, '確定鈕關閉');
        assert.equals(ACADEMY_SUPPORT_FORMATION_FALLBACK_ZH_TW['ui.academy.supportform.error.DUPLICATE_GENERAL'], view.texts.supportFormationError);
        let called = false;
        assert.isTrue(!pickAcademySupportConfirm(model, s, () => { called = true; }), '不合法不回呼');
        assert.isTrue(!called);
    });

    suite.test('確定：編組合法才回呼 onConfirm(state) 並回 true', () => {
        const s = applyAcademySupportOwnPick(createEmptyAcademySupportFormation(), 'G_OWN2');
        const model = buildAcademySupportFormationModel(input([]), s);
        let got: AcademySupportFormationState | null = null;
        assert.isTrue(pickAcademySupportConfirm(model, s, (st) => { got = st; }));
        assert.equals(s, got as AcademySupportFormationState | null, '回呼帶出同一編組狀態');
    });

    suite.test('清除：自有格與借用格各自可清', () => {
        const snaps = [snap('P_A', 'G_A', 2)];
        let s = applyAcademySupportOwnPick(createEmptyAcademySupportFormation(), 'G_OWN1');
        const m = buildAcademySupportFormationModel(input(snaps), s);
        s = applyAcademySupportBorrowPick(s, m, m.borrowCandidates[0].cardKey);
        assert.equals(null, applyAcademySupportSlotClear(s, 0).ownSlots[0]);
        assert.equals(null, applyAcademySupportBorrowClear(s).borrowedCardKey);
        assert.equals(s, applyAcademySupportSlotClear(s, 99), '越界不動');
    });

    suite.test('列數上限：自有最多 8 列、借用最多 6 列', () => {
        const own = Array.from({ length: 12 }, (_, i) => ({ generalId: `O${i}`, displayName: `o${i}` }));
        const snaps = Array.from({ length: 10 }, (_, i) => snap(`P_${i}`, `B${i}`, 1));
        const base = input(snaps);
        const model = buildAcademySupportFormationModel({ ...base, ownCandidates: own }, createEmptyAcademySupportFormation());
        assert.equals(ACADEMY_SUPPORT_OWN_ROWS, model.ownRows.length);
        assert.equals(ACADEMY_SUPPORT_BORROW_ROWS, model.borrowRows.length);
    });

    suite.test('畫面：空列隱藏、列名與空格字正確、確定鈕隨編組合法開關', () => {
        const model = buildAcademySupportFormationModel(input([]), createEmptyAcademySupportFormation());
        const view = academySupportFormationView(model, identity);
        assert.equals('自有甲', view.texts.supportPickOwnName0);
        assert.equals(true, view.actives.supportPickOwn1);
        assert.equals(false, view.actives.supportPickOwn2, '沒有第三張卡就隱藏');
        assert.equals('空位', view.texts.supportSlotName0);
        assert.equals(false, view.enabled.supportSlot0, '空格不可點');
        assert.equals(true, view.actives.supportBorrowEmpty, '沒有可借者顯示空字');
        assert.equals('編組完成，可以入學', view.texts.supportFormationError);
        assert.equals(true, view.enabled.supportFormationConfirm);
    });

    suite.test('畫面：不能借的列有原因字，可借列可點', () => {
        const snaps = [snap('P_A', 'G_A', 2), snap('P_B', 'G_B', 1)];
        const first = commitBorrow(createEmptyAcademyBorrowLedger(), normalizeAcademyBorrowRules(RAW_RULES), { borrowerId: ME, snapshot: snap('P_A', 'G_A', 2), turn: 0 });
        assert.isTrue(first !== null, '前置借用成立');
        const inp = { ...input(snaps, 1), ledger: first!.ledger };
        const model = buildAcademySupportFormationModel(inp, createEmptyAcademySupportFormation());
        const view = academySupportFormationView(model, identity);
        const blockedIdx = model.borrowRows.findIndex((r) => !r.candidate.canBorrow);
        const okIdx = model.borrowRows.findIndex((r) => r.candidate.canBorrow);
        assert.isTrue(blockedIdx >= 0 && okIdx >= 0, '兩種列都存在');
        assert.equals('目前無法借用', view.texts[`supportPickBorrowReason${blockedIdx}`]);
        assert.equals(true, view.actives[`supportPickBorrowReason${blockedIdx}`]);
        assert.equals(true, view.enabled[`supportPickBorrow${blockedIdx}`], '被擋的列也要可點，點了由控制器給原因');
        assert.equals(true, view.enabled[`supportPickBorrow${okIdx}`]);
    });

    suite.test('版面：畫面用到的每個節點 id 都在版面裡；每個 skin 槽都在 skin 檔裡', () => {
        const model = buildAcademySupportFormationModel(input([snap('P_A', 'G_A', 2)]), createEmptyAcademySupportFormation());
        const view = academySupportFormationView(model, identity);
        const ids = new Set(layoutNodes().map((n) => n.id).filter((x): x is string => typeof x === 'string'));
        const used = [...Object.keys(view.texts), ...Object.keys(view.actives), ...Object.keys(view.enabled)];
        for (const k of used) {
            if (k.startsWith('supportPickOwnName') || k.startsWith('supportPickBorrowName')) continue; // 名稱列在列內，仍需有 id
            assert.isTrue(ids.has(k), `版面缺少節點 id ${k}`);
        }
        const skin = readJson<{ slots: Record<string, unknown> }>(path.join(SPEC, 'skins/academy-support-formation-default.json'));
        for (const n of layoutNodes()) {
            if (n.skinSlot) assert.isTrue(n.skinSlot in skin.slots, `skin 缺 ${n.skinSlot}`);
            if (n.styleSlot) assert.isTrue(n.styleSlot in skin.slots, `skin 缺 ${n.styleSlot}`);
        }
    });

    suite.test('screen 指向本版面與 skin', () => {
        const screen = readJson<{ layout: string; skin: string; uiId: string }>(path.join(SPEC, 'screens/academy-support-formation-screen.json'));
        assert.equals('academy-support-formation-main', screen.layout);
        assert.equals('academy-support-formation-default', screen.skin);
        assert.equals('AcademySupportFormation', screen.uiId);
    });

    suite.test('語系：四語系分檔齊全，繁中後備字與 zh-TW 分檔一致，且不含「AI」「系統」', () => {
        const keys = Object.keys(ACADEMY_SUPPORT_FORMATION_FALLBACK_ZH_TW);
        for (const lang of ['zh-TW', 'zh-CN', 'en', 'ja']) {
            const dict = readJson<Record<string, string>>(path.join(RES, `i18n/parts/ACADSUPPORT.${lang}.json`));
            for (const k of keys) assert.isTrue(typeof dict[k] === 'string' && dict[k].length > 0, `${lang} 缺 ${k}`);
            if (lang === 'zh-TW' || lang === 'zh-CN') {
                for (const v of Object.values(dict)) {
                    assert.isTrue(v.indexOf('AI') < 0 && v.indexOf('系統') < 0 && v.indexOf('系统') < 0, `${lang} 含禁用字：${v}`);
                }
            }
        }
        const tw = readJson<Record<string, string>>(path.join(RES, 'i18n/parts/ACADSUPPORT.zh-TW.json'));
        for (const k of keys) assert.equals(ACADEMY_SUPPORT_FORMATION_FALLBACK_ZH_TW[k], tw[k], `後備字與分檔一致 ${k}`);
    });

    suite.test('同一武將兩張（PROG-2-12620）：種子編組照樣放入、不自動刪；撞人時確定鈕關、顯示原因；清掉一格後合法', () => {
        // SUP_ZHAO_YUN（R）與 SUP_ZHAO_SSR_01（SSR）是同一位趙雲
        const seeded = seedAcademySupportOwn(['SUP_ZHAO_YUN', 'SUP_ZHAO_SSR_01', 'SUP_ZHAO_YUN']);
        assert.equals('SUP_ZHAO_YUN,SUP_ZHAO_SSR_01,,,', seeded.ownSlots.map((g) => g ?? '').join(','), '同一 id 只留一格，撞人的兩張都保留');
        const model = buildAcademySupportFormationModel(input([]), seeded);
        assert.equals(1, model.duplicates.length, '偵測到一位撞人');
        assert.equals(false, model.canConfirm, '撞人時不可確定');
        const view = academySupportFormationView(model, identity);
        assert.equals(ACADEMY_SUPPORT_FORMATION_FALLBACK_ZH_TW['ui.academy.supportform.error.DUPLICATE_PERSON'], view.texts.supportFormationError);
        assert.equals(false, view.enabled.supportFormationConfirm);
        let called = false;
        assert.isTrue(!pickAcademySupportConfirm(model, seeded, () => { called = true; }));
        assert.isTrue(!called, '撞人不回呼');
        const fixed = applyAcademySupportSlotClear(seeded, 1);
        const m2 = buildAcademySupportFormationModel(input([]), fixed);
        assert.equals(0, m2.duplicates.length);
        assert.isTrue(m2.canConfirm, '換掉一張後可確定');
    });

    suite.test('同一武將兩張：點被擋的自有列不放入，列上有小鎖、名稱不加長字', () => {
        const s = applyAcademySupportOwnPick(createEmptyAcademySupportFormation(), 'SUP_ZHAO_YUN');
        const own = [{ generalId: 'SUP_ZHAO_YUN', displayName: '趙雲' }, { generalId: 'SUP_ZHAO_SSR_01', displayName: '趙雲' }];
        const model = buildAcademySupportFormationModel({ ...input([]), ownCandidates: own }, s);
        const row = model.ownRows[1];
        assert.isTrue(row.blocked, '另一張被擋');
        assert.equals(s, applyAcademySupportOwnPick(s, row.generalId), '狀態不變');
        const view = academySupportFormationView(model, identity);
        assert.equals('趙雲', view.texts.supportPickOwnName1, '名稱不加長字');
        assert.equals(true, view.actives.supportPickOwnLock1, '小鎖');
        assert.equals(true, view.enabled.supportPickOwn1, '仍可點（點了會給原因）');
        assert.equals(false, view.actives.supportPickOwnLock0, '沒被擋的列沒有小鎖');
    });

    suite.test('提示覆寫：傳入 notice 時錯誤行顯示該提示，不傳則依編組狀態', () => {
        const model = buildAcademySupportFormationModel(input([]), createEmptyAcademySupportFormation());
        const withNotice = academySupportFormationView(model, identity, '這位武將已在編組中');
        assert.equals('這位武將已在編組中', withNotice.texts.supportFormationError);
        const plain = academySupportFormationView(model, identity, null);
        assert.equals(ACADEMY_SUPPORT_FORMATION_FALLBACK_ZH_TW['ui.academy.supportform.ready'], plain.texts.supportFormationError);
    });

    suite.test('同一武將兩張：借用格與自有格撞人（同一位趙雲）時確定鈕關', () => {
        const s: AcademySupportFormationState = {
            ownSlots: ['SUP_ZHAO_YUN', null, null, null, null],
            borrowedCardKey: `borrowed:${ME}:SUP_ZHAO_SSR_01`,
            borrowedGeneralId: 'SUP_ZHAO_SSR_01',
        };
        const model = buildAcademySupportFormationModel(input([]), s);
        assert.equals(1, model.duplicates.length, '借用格也算進撞人');
        assert.equals(false, model.canConfirm);
        assert.equals(false, academySupportFormationView(model, identity).enabled.supportFormationConfirm);
    });

    return suite;
}
