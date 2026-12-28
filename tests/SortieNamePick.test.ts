/**
 * SortieNamePick.test.ts — 參謀官／副官點名直選：真的控制器＋GameSession 驗資格，面板掛載點擊。
 */
import { Node, UITransform } from 'cc';
import { assert, TestSuite } from './TestRunner';
import { withNodes } from './UiKit.test';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { SortieSetupController } from '../assets/scripts/ui/core/SortieSetupController';
import { SORTIE_FORMATION_SLOT, sortieFormationActionsOf } from '../assets/scripts/ui/core/SortieFormationActions';
import { openSortieNamePick, sortieNamePickEnabled } from '../assets/scripts/ui/components/SortieNamePickPanel';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';

const officer = (id: string, extra: Partial<GeneralConfig> = {}): GeneralConfig => ({
    id, name: id, faction: 'player', age: 25, hp: 1000, str: 60, int: 60, lea: 60, pol: 60, cha: 60, luk: 50, ...extra,
} as GeneralConfig);

const { strategist: ST, deputy: DP } = SORTIE_FORMATION_SLOT;

async function setup(extra: GeneralConfig[] = []) {
    const s = new GameSession(7);
    s.setRosterStore(new InMemoryRosterStore([
        officer('lead', { bloodlineId: 'blood-lead' }),
        officer('wise', { bloodlineId: 'blood-wise' }),
        officer('calm'),
        officer('lead-twin', { bloodlineId: 'blood-lead' }),
        officer('wise-twin', { bloodlineId: 'blood-wise' }),
        officer('child', { age: 12 }),
        officer('tired', { vitality: 10 }),
        ...extra,
    ]));
    assert.isTrue(await s.setLeadGeneral('lead'));
    const ctrl = new SortieSetupController({ session: s });
    const actions = sortieFormationActionsOf(ctrl);
    const listed = (slot: number): string[] => actions.candidatesOf(slot).map((c) => c.id ?? '-');
    const support = (): string => `${s.sortieSupport.strategistUid ?? '-'}/${s.sortieSupport.deputyUid ?? '-'}`;
    const notice = (): string => ctrl.getView().texts.sortieNotice;
    return { s, ctrl, actions, listed, support, notice };
}

const find = (root: Node, name: string): Node | null => {
    if (root.name === name) return root;
    for (const c of root.children) { const hit = find(c, name); if (hit) return hit; }
    return null;
};
const all = (root: Node, prefix: string): Node[] => [...(root.name.startsWith(prefix) ? [root] : []), ...root.children.flatMap((c) => all(c, prefix))];
const tap = (node: Node): void => { node.emit(Node.EventType.TOUCH_START); node.emit(Node.EventType.TOUCH_END); };
const captionOf = (node: Node): string => (find(node, 'Caption') as unknown as { getComponent(t: unknown): { string: string } }).getComponent(require('cc').Label).string;

export function createSortieNamePickSuite(): TestSuite {
    const suite = new TestSuite('SortieNamePick (出征點名直選參謀官／副官)');

    suite.test('主將：兩個位置都不在名單；硬選也不生效', async () => {
        const t = await setup();
        for (const slot of [ST, DP]) {
            assert.isFalse(t.listed(slot).includes('lead'));
            t.actions.onChoose(slot, 'lead');
            assert.equals('-/-', t.support());
            assert.isTrue(t.notice() !== '', '要寫拒絕原因');
        }
        assert.equals('lead', t.s.leadGeneralId);
    });

    suite.test('同名血統：與主將或另一格撞血統，選了不生效、原編制保留', async () => {
        const t = await setup();
        t.actions.onChoose(ST, 'lead-twin');
        t.actions.onChoose(DP, 'lead-twin');
        assert.equals('-/-', t.support());
        t.actions.onChoose(ST, 'wise');
        t.actions.onChoose(DP, 'calm');
        t.actions.onChoose(DP, 'wise-twin');
        assert.equals('wise/calm', t.support());
        assert.equals('sortie.issue.SAME_BLOODLINE', t.notice());
        // 另一格的現任者不在名單，硬選也不會兼任
        assert.isFalse(t.listed(DP).includes('wise'));
        t.actions.onChoose(DP, 'wise');
        assert.equals('wise/calm', t.support());
    });

    suite.test('不能出戰（未滿 15 歲、精力不足、不在名冊）：不在名單，硬選也不生效', async () => {
        const t = await setup();
        for (const id of ['child', 'tired', 'nobody']) {
            for (const slot of [ST, DP]) {
                assert.isFalse(t.listed(slot).includes(id), id);
                t.actions.onChoose(slot, id);
                assert.equals('-/-', t.support(), id);
                assert.equals('sortie.issue.UNKNOWN_GENERAL', t.notice(), id);
            }
        }
    });

    suite.test('合規的人選得到，不派清得掉，成功後沒有舊通知', async () => {
        const t = await setup();
        t.actions.onChoose(ST, 'lead');
        t.actions.onChoose(ST, 'wise');
        assert.equals('wise/-', t.support());
        assert.equals('', t.notice());
        t.actions.onChoose(ST, null);
        assert.equals('-/-', t.support());
    });

    suite.test('開關：只有預覽版且網址 sortieNamePick=1', () => {
        assert.isTrue(sortieNamePickEnabled(true, '?a=1&sortieNamePick=1'));
        assert.isFalse(sortieNamePickEnabled(false, '?sortieNamePick=1'));
        assert.isFalse(sortieNamePickEnabled(true, '?sortieNamePick=10'));
        assert.isFalse(sortieNamePickEnabled(true, ''));
        assert.isFalse(sortieNamePickEnabled());
    });

    suite.test('掛上面板：點名字選定並標現任、翻頁、返回鍵收掉（直、橫向）', () => withNodes(async () => {
        const many = Array.from({ length: 40 }, (_, i) => officer(`g${i}`));
        // 測試替身的 css 比例是 1：直接用手機的 css 尺寸
        for (const [w, h] of [[390, 844], [844, 390]]) {
            const t = await setup(many);
            const parent = new Node('Host');
            parent.addComponent(UITransform).setContentSize(w, h);
            const log: string[] = [];
            const panel = openSortieNamePick(parent, {
                title: { literal: '換參謀官' }, slot: ST, actions: t.actions,
                currentId: () => t.s.sortieSupport.strategistUid,
                notice: t.notice, onChosen: () => log.push('chosen'), onClose: () => log.push('closed'),
            });
            const cells = (): Node[] => all(panel.node, 'UiButton:sortie.name.cell');
            const captions = (): string[] => cells().map(captionOf);
            assert.equals('不派（現任）', captions()[0]);
            const size = find(panel.node, 'Content')!.getComponent(UITransform)!;
            for (const b of all(panel.node, 'UiButton:sortie.name.')) {
                assert.isTrue(Math.abs(b.position.x) <= size.width / 2 && Math.abs(b.position.y) <= size.height / 2, `${w} 超出內容區`);
            }

            tap(cells()[captions().indexOf('wise')]);
            assert.equals('wise/-', t.support());
            assert.isTrue(captions().includes('wise（現任）'));
            assert.equals('chosen', log.join());

            const first = captions().join();
            tap(find(panel.node, 'UiButton:sortie.name.next')!);
            assert.isTrue(captions().join() !== first, '翻頁沒換人');
            tap(find(panel.node, 'UiButton:sortie.name.prev')!);
            assert.equals(first, captions().join());

            const back = find(panel.node, 'UiButton:sortie.nameBack')!;
            assert.isTrue(back.position.x > 0 && back.position.y > 0, '返回鍵要在右上角');
            tap(back);
            assert.equals('chosen,closed', log.join());
            assert.isFalse(panel.node.isValid);
            panel.close();
        }
    }));

    return suite;
}
