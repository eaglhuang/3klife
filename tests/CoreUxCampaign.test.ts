import { assert, TestSuite } from './TestRunner';
import { createRivalWorld, NATION_DEFS, type NationState, type RivalWorld } from '../assets/scripts/core/systems/RivalNations';
import { campaignBoard, campaignResultScreen, type CampaignBoardState } from '../assets/scripts/ui/coreux/CampaignLayout';
import { goToWar, relationAfterSortie, sortie, type CampaignDeps, type CampaignGeneral } from '../assets/scripts/ui/coreux/CampaignModel';
import { rivalNation } from '../assets/scripts/ui/coreux/DiplomacyModel';
import { rivalText } from '../assets/scripts/ui/coreux/RivalText';
import type { UxItem } from '../assets/scripts/ui/coreux/UxDraw';
import { checkUxScreen, UX_TEST_SIZES } from './coreux/uxScreenCheck';

const t = rivalText();
const leader = (id: string): { id: string; name: string } => ({ id: NATION_DEFS.find((d) => d.id === id)!.leaderId, name: id === 'wei' ? '曹操' : '公孫瓚' });
const SQUAD: CampaignGeneral[] = [
    { id: 'guan-yu', name: '關羽', str: 97, int: 75, lea: 95 },
    { id: 'zhang-fei', name: '張飛', str: 98, int: 30, lea: 85 },
    { id: 'zhao-yun', name: '趙雲', str: 96, int: 76, lea: 91 },
];
const world = (id = 'wei', over: Partial<NationState> = {}): RivalWorld => ({ nations: createRivalWorld().nations.map((n) => (n.id === id ? { ...n, ...over } : n)) });
const board = (w: RivalWorld, over: Partial<CampaignBoardState> = {}): CampaignBoardState => ({
    nations: w.nations, leader, selected: 'wei', scroll: 0, gold: 3200, squad: SQUAD, left: null, wanted: null, confirming: false, note: '', ...over,
});
const draw = (s: CampaignBoardState): UxItem[] => campaignBoard(1920, 1080, s, t).items;
const button = (items: UxItem[], name: string): Extract<UxItem, { k: 'button' }> | undefined => items.find((d): d is Extract<UxItem, { k: 'button' }> => d.k === 'button' && d.name === name);
const words = (items: UxItem[]): string => items.flatMap((d) => (d.k === 'text' ? [d.text] : [])).join('|');

function deps(start: RivalWorld, over: Partial<CampaignDeps> = {}): CampaignDeps & { log: string[] } {
    let w = start;
    let gold = 3200;
    const log: string[] = [];
    return {
        world: () => w, setWorld: async (next) => { w = next; log.push('save'); }, squad: () => SQUAD, gold: () => gold,
        grantGold: (n) => { gold += n; log.push(`gold ${n}`); }, random: () => 0.5, sortiesLeft: () => null,
        recordBattle: (_squad, id) => { log.push(`battle ${id} ${rivalNation(w, id)?.territories}`); }, recordWar: (id) => { log.push(`war ${id}`); }, log, ...over,
    };
}

export function createCoreUxCampaignSuite(): TestSuite {
    const suite = new TestSuite('CoreUxCampaign（征伐新畫面 PROG-2-12424）');

    suite.test('預設出征；沒限制次數就不顯示，有限制才寫還剩幾次，用完變暗', () => {
        const free = draw(board(world()));
        assert.equals('出征打曹操', button(free, 'BtnRivalMain')?.label);
        assert.isFalse(words(free).includes('這一季還能打'));
        assert.isTrue(words(draw(board(world(), { left: 2 }))).includes('這一季還能打 2 次'));
        const done = draw(board(world(), { left: 0 }));
        assert.equals('這一季打完了', button(done, 'BtnPickSortie')?.sub);
        assert.equals('跟曹操宣戰', button(done, 'BtnRivalMain')?.label);
    });

    suite.test('不能做的寫原因；兩樣都不能做就沒有主按鈕', () => {
        assert.equals('沒有人能出戰', button(draw(board(world(), { squad: [] })), 'BtnPickSortie')?.sub);
        assert.equals('正在打仗', button(draw(board(world('wei', { atWar: true }))), 'BtnPickWar')?.sub);
        assert.equals('打贏能拿黃金', button(draw(board(world('wei', { territories: 0 }))), 'BtnPickSortie')?.sub);
        assert.equals(undefined, button(draw(board(world('wei', { fallen: true }))), 'BtnRivalMain'));
    });

    suite.test('確認窗：寫清楚帶誰、交情變多少；是盟友要先提醒', () => {
        const text = words(draw(board(world('wei', { relation: -30 }), { confirming: true })));
        for (const s of ['帶這 3 位去打曹操？', '關羽', '張飛', '趙雲', '打贏：擊退敵軍，還有黃金。', '不管輸贏，交情都會變 −80，而且開始打仗。']) assert.isTrue(text.includes(s), s);
        assert.isFalse(text.includes('不再是盟友'));
        assert.isTrue(words(draw(board(world('wei', { allied: true, relation: 80 }), { confirming: true, wanted: 'war' }))).includes('你們也不再是盟友。'));
    });

    suite.test('給了敵方倍率才寫有效兵力；1 倍不提假消息', () => {
        const ask = (enemyFactor?: number): string => words(draw(board(world(), { confirming: true, enemyFactor })));
        assert.isFalse(ask().includes('有效兵力'));
        assert.isTrue(ask(1).includes('敵方有效兵力約 9,000') && !ask(1).includes('假消息'));
        assert.isTrue(ask(1.15).includes('敵方有效兵力約 10,350（假消息 ×1.15）'), ask(1.15));
    });

    suite.test('奪回失城：結果頁寫拿回哪座城；沒奪回照舊', async () => {
        const run = async (takes: boolean) => {
            let lost = [{ id: 'jiangling', name: '江陵' }];
            const d = deps(world(), { lostCities: () => lost, recordBattle: () => { if (takes) lost = []; } });
            return words(campaignResultScreen(1920, 1080, (await sortie(d, 'wei'))!, leader('wei'), t).items);
        };
        const back = await run(true);
        assert.isTrue(back.includes('奪回了江陵') && !back.includes('擊退敵軍'), back);
        assert.isFalse((await run(false)).includes('奪回了'));
    });

    suite.test('出征：黃金入帳、先寫戰報再存檔，結果與實際存檔一致', async () => {
        const d = deps(world('wei', { relation: -30 }));
        const r = (await sortie(d, 'wei'))!;
        assert.isTrue(r.win && r.land);
        assert.equals('gold 770,battle wei 5,save', d.log.join());
        assert.equals(770, r.gold);
        const text = words(campaignResultScreen(1920, 1080, r, leader('wei'), t).items);
        for (const s of ['打贏了！', '擊退敵軍', '+770', '9,000 變 6,300', '5 塊變 4 塊', '−30 變 −80']) assert.isTrue(text.includes(s), s);
        for (const relation of [-90, 0, 100]) {
            const w = world('wei', { relation });
            const after = (await sortie(deps(w), 'wei'))!.relation.after;
            assert.equals(after, relationAfterSortie(rivalNation(w, 'wei')!));
        }
    });

    suite.test('打輸沒有黃金也沒有領地；沒人、次數用完都不會開打', async () => {
        const weak = deps(world(), { squad: () => [{ id: 'a', name: '小兵', str: 10, int: 10, lea: 10 }] });
        const r = (await sortie(weak, 'wei'))!;
        assert.isTrue(!r.win && !r.land && r.gold === 0);
        assert.equals('battle wei 5,save', weak.log.join());
        const text = words(campaignResultScreen(1920, 1080, r, leader('wei'), t).items);
        assert.isTrue(text.includes('打輸了') && text.includes('這次什麼都沒拿到') && !text.includes('領地'));
        const floor = (await sortie(deps(world('wei', { relation: -100 })), 'wei'))!;
        assert.isFalse(words(campaignResultScreen(1920, 1080, floor, leader('wei'), t).items).includes('−100 變'));
        for (const over of [{ squad: () => [] }, { sortiesLeft: () => 0 }]) {
            const d = deps(world(), over);
            assert.isTrue((await sortie(d, 'wei')) === null);
            assert.equals('', d.log.join());
        }
    });

    suite.test('宣戰：交情直接 −100，已經在打就不再宣', async () => {
        const d = deps(world());
        assert.equals(-100, await goToWar(d, 'wei'));
        assert.equals('war wei,save', d.log.join());
        assert.isTrue((await goToWar(d, 'wei')) === null);
    });

    suite.test('手機、平板、電腦的橫直屏都不出界、不重疊、字與按鈕夠大', async () => {
        const w = world('gongsunzan', { relation: 80, allied: true, troops: 123456, territories: 12 });
        const won = (await sortie(deps(world('gongsunzan', { troops: 3500 })), 'gongsunzan'))!;
        const lost = (await sortie(deps(w, { squad: () => SQUAD.slice(0, 1) }), 'gongsunzan'))!;
        assert.isTrue(won.win && !lost.win);
        const at = { selected: 'gongsunzan', scroll: 9 };
        const errors = UX_TEST_SIZES.flatMap((size) => {
            const boards = [board(w, { ...at, left: 2 }), board(w, { ...at, left: 0, gold: 1234567 }), board(world('gongsunzan', { atWar: true }), { ...at, squad: [], note: '已經跟公孫瓚宣戰，交情變 −100。' })];
            const open = [board(w, at), board(w, { ...at, squad: SQUAD.slice(0, 1) }), board(w, { ...at, wanted: 'war' }), board(w, { ...at, enemyFactor: 1 }), board(w, { ...at, enemyFactor: 1.15 })];
            return [
                ...[...boards.map((s) => campaignBoard(size.w, size.h, s, t, size.insets)), ...[won, lost].map((r) => campaignResultScreen(size.w, size.h, r, leader('gongsunzan'), t, size.insets))]
                    .flatMap(({ frame, items }) => checkUxScreen(size, frame, items)),
                // 確認窗疊在整頁上面，只查窗子裡的東西
                ...open.flatMap((s) => {
                    const under = campaignBoard(size.w, size.h, s, t, size.insets).items.length;
                    const { frame, items } = campaignBoard(size.w, size.h, { ...s, confirming: true }, t, size.insets);
                    return checkUxScreen(size, frame, items.slice(under));
                }),
            ];
        });
        assert.equals('', [...new Set(errors)].join('\n'));
    });

    return suite;
}
