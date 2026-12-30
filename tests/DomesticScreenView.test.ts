/**
 * DomesticScreenView.test.ts — 內政新畫面：橫直版面對得上內容、格子縮放、GameSession 資料來源（PROG-2-12384）
 *
 * Unity 對照：檢查 Prefab 節點名稱與 ViewModel 對得起來的 EditMode 測試。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import { DEFAULT_DOMESTIC_UX } from '../assets/scripts/core/systems/DomesticGovernorView';
import { DomesticMainModel } from '../assets/scripts/ui/core/DomesticMainModel';
import { DomesticPanelController } from '../assets/scripts/ui/core/DomesticPanelController';
import { domesticScreenNodes, domesticTileScale } from '../assets/scripts/ui/core/DomesticScreenView';
import { domesticSessionDeps } from '../assets/scripts/ui/core/DomesticSessionDeps';

interface LayoutNode { id?: string; styleSlot?: string; skinSlot?: string; children?: LayoutNode[] }
const SPEC = path.join(__dirname, '../assets/resources/ui-spec');
const read = <T>(file: string): T => JSON.parse(fs.readFileSync(path.join(SPEC, file), 'utf8')) as T;
const LAYOUTS = ['layouts/domestic-main.json', 'layouts/domestic-main.portrait.json'];
const flat = (node: LayoutNode): LayoutNode[] => [node, ...(node.children ?? []).flatMap(flat)];
const nodesOf = (file: string): LayoutNode[] => flat(read<{ root: LayoutNode }>(file).root);
const general = (id: string, patch: Partial<GeneralConfig>): GeneralConfig =>
    ({ id, name: id, status: 'active', str: 50, int: 50, pol: 50, cha: 50, ...patch } as unknown as GeneralConfig);

function harness() {
    const session = new GameSession();
    session.setRosterStore(new InMemoryRosterStore([general('a', { pol: 90 }), general('b', { cha: 80 }), general('kid', { age: 1 })]));
    const deps = domesticSessionDeps(session, { t: (key) => key, tuning: () => DEFAULT_DOMESTIC_UX, choose: (task) => session.chooseDomesticTask(task, () => undefined) });
    return { session, deps, model: new DomesticMainModel(deps, new DomesticPanelController(deps)) };
}

export function createDomesticScreenViewSuite(): TestSuite {
    const suite = new TestSuite('DomesticScreenView（內政橫直畫面 PROG-2-12384）');

    suite.test('橫式與直式節點完全同一組，程式不用分方向', () => {
        const [land, port] = LAYOUTS.map((file) => nodesOf(file).map((node) => node.id).sort());
        assert.equals(land.join(','), port.join(','));
        assert.equals(land.length, new Set(land).size, 'id 不重複');
    });

    suite.test('每個文字與開關都有對應節點；樣式都存在', () => {
        const { session, model } = harness();
        session.assignGovernor('farming', 'a');
        session.setAutoGovernance(true);
        const main = model.main();
        assert.isDefined(main.raise ?? undefined, '開著自動治理且有主事會舉手');
        const view = domesticScreenNodes(main, { journalLabel: '晨報', journalPending: true });
        assert.equals('晨報 ●', view.texts.btnOpenJournalHubLabel);
        const skin = read<{ slots: Record<string, unknown> }>('skins/domestic-screen.skin.json').slots;
        for (const file of LAYOUTS) {
            const nodes = nodesOf(file);
            const ids = new Set(nodes.map((node) => node.id));
            const keys = [...Object.keys(view.texts), ...Object.keys(view.actives), ...Object.keys(view.colors)];
            assert.equals('', keys.filter((key) => !ids.has(key)).join(','), file);
            assert.equals('', nodes.map((node) => node.styleSlot ?? node.skinSlot).filter((slot) => slot && !skin[slot]).join(','), file);
        }
    });

    suite.test('動作按鈕三種樣子一次只亮一種；提示行與舉手條不會同時出現', async () => {
        const { model } = harness();
        const lit = (s: string) => ['Gold', 'Done', 'Off'].filter((kind) => domesticScreenNodes(model.main()).actives[`do${s}${kind}`]).join(',');
        assert.equals('Gold', lit('Farming'));
        await model.act('farming');
        assert.equals('Done', lit('Farming'));
        assert.equals('Off', lit('Arms'));
        const { actives } = domesticScreenNodes(model.main());
        assert.equals(true, actives.hintLabel !== actives.raiseStrip);
    });

    suite.test('格子縮放：放大有上限、縮小不超出格子', () => {
        assert.equals(1.3, domesticTileScale({ width: 2000, height: 2000 }, { width: 560, height: 272 }));
        const scale = domesticTileScale({ width: 576, height: 220 }, { width: 560, height: 272 });
        assert.equals(true, 272 * scale <= 220 - 16 + 1e-6 && 560 * scale <= 576 - 16 + 1e-6);
    });

    suite.test('資料來源接 GameSession：指派真的生效，年紀太小的人不能派', () => {
        const { session, deps, model } = harness();
        model.open('farming');
        assert.equals('a', model.picker()!.selectedId, '預設看政治最高的閒人');
        assert.equals(null, model.press('go'));
        assert.equals('a', session.governanceAssignments.find((item) => item.task === 'farming')?.generalUid);
        model.open('arms');
        assert.equals(true, model.picker()!.rows.find((row) => row.id === 'kid')?.dim);
        assert.equals(session.domesticLedger.stock.food, deps.stock().food);
        assert.equals(null, session.domesticBlockOf('a'));
    });

    return suite;
}
