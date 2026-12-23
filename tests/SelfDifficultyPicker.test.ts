/**
 * SelfDifficultyPicker.test.ts — 自選難度小窗：選項清單、開關關閉時不彈、選擇結果、版面節點。
 *
 * 鎖住：
 * - 四個選項固定順序（easy／normal／hard／nightmare），強度記號 1～4 個，獎勵倍數 ×0.7／×1／×1.3／×1.6。
 * - 缺字時退回中文後備；上次選的只在本次記憶中高亮。
 * - 功能開關關閉（預設）時 shouldOpenSelfDifficultyPicker 一律 false；極速決戰、教學戰、沒有關卡都不彈。
 * - 記憶：待帶難度只取一次；沒有待帶時開戰參數不出現 selfDifficulty 欄位。
 * - 控制器：點一顆 → 記憶＋關窗＋onPick；返回 → 關窗＋onBack、不出征。
 * - 版面 JSON：節點 id 齊全；返回鍵在右上角；每顆按鈕至少 230×170（設計寬 1080 下）。
 *
 * Unity 對照：EditMode Test，不開 Scene；Popup Presenter 用假宿主驅動。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { readLobbySceneSources } from './helpers/readLobbySceneSources';
import { SELF_DIFFICULTY_ENABLED, type SelfDifficulty } from '../assets/scripts/core/systems/SelfDifficulty';
import {
    SELF_DIFFICULTY_META,
    createSelfDifficultyMemory,
    selfDifficultyEntryParams,
    selfDifficultyOptions,
    selfDifficultyPickerView,
    shouldOpenSelfDifficultyPicker,
    type SelfDifficultyPickerView,
} from '../assets/scripts/ui/core/SelfDifficultyPicker';
import { SelfDifficultyPickerController } from '../assets/scripts/ui/core/SelfDifficultyPickerController';

const ROOT = path.join(__dirname, '..');
const UI_SPEC = path.join(ROOT, 'assets', 'resources', 'ui-spec');

/** 只看 key 不翻譯：缺字 */
const noText = (key: string): string => key;

interface FakeHost { node: { active: boolean }; }

/** 掛好的假宿主：記下綁定的按鈕 id 與處理函式 */
function fakeMount(): { mountHost: (bindings: Array<{ buttonId: string; handler: () => void }>) => Promise<FakeHost>; bindings: Map<string, () => void>; applied: SelfDifficultyPickerView[]; apply: (host: FakeHost, view: SelfDifficultyPickerView) => void } {
    const bindings = new Map<string, () => void>();
    const applied: SelfDifficultyPickerView[] = [];
    return {
        bindings,
        applied,
        mountHost: async (list) => {
            for (const b of list) bindings.set(b.buttonId, b.handler);
            return { node: { active: true } };
        },
        apply: (_host, view) => { applied.push(view); },
    };
}

function readLayout(file: string): { canvas: { designWidth: number }; ids: Map<string, { width: number; height: number; right?: number; top?: number }> } {
    const json = JSON.parse(fs.readFileSync(path.join(UI_SPEC, 'layouts', file), 'utf8'));
    const ids = new Map<string, { width: number; height: number; right?: number; top?: number }>();
    const walk = (node: { id?: string; width?: number; height?: number; widget?: { right?: number; top?: number }; children?: unknown[] }): void => {
        if (node.id) ids.set(node.id, { width: node.width ?? 0, height: node.height ?? 0, right: node.widget?.right, top: node.widget?.top });
        for (const child of (node.children ?? []) as Array<typeof node>) walk(child);
    };
    walk(json.root);
    return { canvas: json.canvas, ids };
}

export function createSelfDifficultyPickerSuite(): TestSuite {
    const suite = new TestSuite('SelfDifficultyPicker (自選難度小窗：選項、開關、記憶、控制器、版面)');

    // ---------- 選項清單 ----------
    suite.test('四個選項順序固定，強度記號 1～4，獎勵倍數與規則層一致', () => {
        const options = selfDifficultyOptions(null, noText);
        assert.equals(['easy', 'normal', 'hard', 'nightmare'].join(','), options.map((o) => o.id).join(','));
        assert.equals('★', options[0].stars);
        assert.equals('★★★★', options[3].stars);
        assert.equals('獎勵 ×0.7', options[0].reward);
        assert.equals('獎勵 ×1', options[1].reward);
        assert.equals('獎勵 ×1.3', options[2].reward);
        assert.equals('獎勵 ×1.6', options[3].reward);
    });

    suite.test('缺字時退回中文後備；有翻譯時用翻譯', () => {
        const fallback = selfDifficultyOptions(null, noText);
        assert.equals('簡易', fallback[0].name);
        assert.equals('噩夢', fallback[3].name);
        const translated = selfDifficultyOptions(null, (key) => (key === 'ui.self_difficulty.hard' ? 'Hard' : key));
        assert.equals('Hard', translated[2].name);
        assert.equals('困難', selfDifficultyOptions(null, noText)[2].name);
    });

    suite.test('上次選的只高亮那一顆；沒選過全部不高亮', () => {
        assert.equals(1, selfDifficultyOptions('hard', noText).filter((o) => o.highlighted).length);
        assert.isTrue(selfDifficultyOptions('hard', noText)[2].highlighted);
        assert.equals(0, selfDifficultyOptions(null, noText).filter((o) => o.highlighted).length);
    });

    suite.test('畫面文字以節點 id 為鍵，四顆按鈕皆可按、返回永遠可按', () => {
        const view = selfDifficultyPickerView('normal', noText);
        assert.equals('選擇難度', view.texts.selfDifficultyTitle);
        assert.equals('返回', view.texts.difficultyBackLabel);
        for (const id of Object.keys(SELF_DIFFICULTY_META) as SelfDifficulty[]) {
            const meta = SELF_DIFFICULTY_META[id];
            assert.isTrue(view.texts[meta.nameTextId].length > 0, `缺名稱 ${meta.nameTextId}`);
            assert.isTrue(view.texts[meta.rewardTextId].includes('獎勵'), `缺獎勵 ${meta.rewardTextId}`);
            assert.isTrue(view.enabled[meta.buttonId] === true, `按鈕不可按 ${meta.buttonId}`);
        }
        assert.isTrue(view.enabled.btnDifficultyBack === true);
        assert.isTrue(view.actives.btnDiffNormal === true);
        assert.isTrue(view.actives.btnDiffEasy === false);
    });

    // ---------- 開關與出現條件 ----------
    suite.test('功能開關預設關閉；關閉時任何出征路徑都不彈窗', () => {
        assert.isFalse(SELF_DIFFICULTY_ENABLED);
        assert.isFalse(shouldOpenSelfDifficultyPicker({ sortieCommandPath: true, tutorial: false, hasEncounter: true }));
        assert.isFalse(shouldOpenSelfDifficultyPicker({ enabled: false, sortieCommandPath: true, tutorial: false, hasEncounter: true }));
    });

    suite.test('開關開啟時只有親自指揮的一般出征才彈；極速決戰、教學戰、無關卡都不彈', () => {
        const base = { enabled: true, sortieCommandPath: true, tutorial: false, hasEncounter: true };
        assert.isTrue(shouldOpenSelfDifficultyPicker(base));
        assert.isFalse(shouldOpenSelfDifficultyPicker({ ...base, sortieCommandPath: false }), '極速決戰或其他入口');
        assert.isFalse(shouldOpenSelfDifficultyPicker({ ...base, tutorial: true }), '教學戰');
        assert.isFalse(shouldOpenSelfDifficultyPicker({ ...base, hasEncounter: false }), '沒有關卡');
    });

    // ---------- 記憶 ----------
    suite.test('待帶難度只取一次；取過後清空', () => {
        const memory = createSelfDifficultyMemory();
        memory.setPending('nightmare');
        assert.equals('nightmare', memory.takePending() as string);
        assert.isTrue(memory.takePending() === null, '第二次取應為 null');
    });

    suite.test('沒有待帶難度時開戰參數不帶 selfDifficulty 欄位（不是 undefined 而是沒有這個鍵）', () => {
        const memory = createSelfDifficultyMemory();
        const empty = selfDifficultyEntryParams(memory);
        assert.isFalse('selfDifficulty' in empty, '空參數不應有 selfDifficulty 鍵');
        memory.setPending('hard');
        assert.equals('hard', selfDifficultyEntryParams(memory).selfDifficulty as string);
        assert.isFalse('selfDifficulty' in selfDifficultyEntryParams(memory), '取過一次後不再帶');
    });

    suite.test('上次選的記在記憶裡（同次遊戲），clearPending 不影響上次選的', () => {
        const memory = createSelfDifficultyMemory();
        assert.isTrue(memory.last() === null);
        memory.pick('easy');
        memory.setPending('easy');
        memory.clearPending();
        assert.equals('easy', memory.last() as string);
        assert.isTrue(memory.takePending() === null);
    });

    // ---------- 控制器 ----------
    suite.test('掛載綁定四顆難度與返回；未掛載時 open 回傳 false', async () => {
        const fake = fakeMount();
        const controller = new SelfDifficultyPickerController({ mountHost: fake.mountHost, apply: fake.apply, memory: createSelfDifficultyMemory() });
        assert.isFalse(controller.open({ onPick: () => {}, onBack: () => {} }));
        await controller.mount();
        for (const id of ['btnDiffEasy', 'btnDiffNormal', 'btnDiffHard', 'btnDiffNightmare', 'btnDifficultyBack']) {
            assert.isTrue(fake.bindings.has(id), `未綁定 ${id}`);
        }
        assert.isFalse(controller.isOpen, '掛載後預設關著');
    });

    suite.test('點一顆：記入記憶、關窗、只回呼 onPick 一次', async () => {
        const fake = fakeMount();
        const memory = createSelfDifficultyMemory();
        const controller = new SelfDifficultyPickerController({ mountHost: fake.mountHost, apply: fake.apply, memory });
        await controller.mount();
        const picked: SelfDifficulty[] = [];
        let backs = 0;
        assert.isTrue(controller.open({ onPick: (d) => { picked.push(d); }, onBack: () => { backs++; } }));
        assert.isTrue(controller.isOpen);
        fake.bindings.get('btnDiffHard')?.();
        assert.equals('hard', picked.join(','));
        assert.equals(0, backs);
        assert.isFalse(controller.isOpen);
        assert.equals('hard', memory.last() as string);
        // 下次打開時高亮上次選的
        controller.open({ onPick: () => {}, onBack: () => {} });
        assert.isTrue(fake.applied[fake.applied.length - 1].actives.btnDiffHard === true);
    });

    suite.test('返回：不回呼 onPick、不記入選擇，只回呼 onBack', async () => {
        const fake = fakeMount();
        const memory = createSelfDifficultyMemory();
        const controller = new SelfDifficultyPickerController({ mountHost: fake.mountHost, apply: fake.apply, memory });
        await controller.mount();
        let picks = 0;
        let backs = 0;
        controller.open({ onPick: () => { picks++; }, onBack: () => { backs++; } });
        fake.bindings.get('btnDifficultyBack')?.();
        assert.equals(0, picks);
        assert.equals(1, backs);
        assert.isFalse(controller.isOpen);
        assert.isTrue(memory.last() === null, '返回不改上次選的');
        assert.isTrue(memory.takePending() === null, '返回不設待帶難度');
    });

    // ---------- 版面 ----------
    suite.test('直式版面（設計寬 1080）與橫式版面都有完整節點；返回鍵在右上角；每顆按鈕至少 230×170', () => {
        const needed = ['selfDifficultyTitle', 'difficultyBackLabel', 'btnDifficultyBack'];
        for (const meta of Object.values(SELF_DIFFICULTY_META)) {
            needed.push(meta.buttonId, meta.nameTextId, meta.starsTextId, meta.rewardTextId);
        }
        for (const file of ['self-difficulty-main.json', 'self-difficulty-main.portrait.json']) {
            const layout = readLayout(file);
            for (const id of needed) {
                assert.isTrue(layout.ids.has(id), `${file} 缺 ${id}`);
            }
            const back = layout.ids.get('btnDifficultyBack');
            assert.isTrue(back !== undefined && back.right === 24 && (back.top ?? 99) < 40, `${file} 返回鍵不在右上角`);
            for (const meta of Object.values(SELF_DIFFICULTY_META)) {
                const button = layout.ids.get(meta.buttonId);
                assert.isTrue(button !== undefined && button.width >= 230 && button.height >= 170, `${file} ${meta.buttonId} 小於 230×170`);
            }
        }
        assert.equals(1080, readLayout('self-difficulty-main.portrait.json').canvas.designWidth);
    });

    suite.test('大廳接線：開戰參數展開 selfDifficultyBattleParams，極速決戰與其他入口不經過小窗', () => {
        const lobby = readLobbySceneSources();
        const start = lobby.indexOf('private _buildBattleEntryParams');
        const body = lobby.slice(start, lobby.indexOf('\n    }\n}', start));
        assert.isTrue(body.includes('...sortieSetup.selfDifficultyBattleParams()'), '組戰鬥參數缺 selfDifficulty 展開');
        const quick = lobby.slice(lobby.indexOf('private async _runQuickSortie'), lobby.indexOf('private _syncLineagePopup'));
        assert.isFalse(quick.includes('selfDifficulty'), '極速決戰不應碰自選難度');
    });

    return suite;
}
