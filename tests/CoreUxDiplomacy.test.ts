import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { createRivalWorld, NATION_DEFS, type NationState, type RivalWorld } from '../assets/scripts/core/systems/RivalNations';
import { respondToRivalProposal } from '../assets/scripts/core/systems/RivalProposals';
import { allianceLine, alliedScene, diplomacyBoard, envoyScene, openingNote, type DiplomacyBoardState } from '../assets/scripts/ui/coreux/DiplomacyLayout';
import { allianceBlock, allyHintNation, answerEnvoy, askAlliance, besiegedByNation, envoyView, giftBlock, giveGift, rivalNation, type DiplomacyDeps } from '../assets/scripts/ui/coreux/DiplomacyModel';
import { scrollTo } from '../assets/scripts/ui/coreux/RivalBoard';
import { RIVAL_TEXT, rivalText } from '../assets/scripts/ui/coreux/RivalText';
import type { UxItem } from '../assets/scripts/ui/coreux/UxDraw';
import { checkUxScreen, UX_TEST_SIZES } from './coreux/uxScreenCheck';

const t = rivalText();
const NAMES = ['曹操', '劉備', '孫權', '呂布', '袁紹', '劉璋', '馬騰', '孟獲', '董卓', '孫堅', '劉表', '公孫瓚', '陶謙', '孔融'];
const leader = (id: string): { id: string; name: string } => {
    const i = NATION_DEFS.findIndex((d) => d.id === id);
    return { id: NATION_DEFS[i].leaderId, name: NAMES[i] };
};
const world = (id = 'wu', over: Partial<NationState> = {}): RivalWorld => ({ nations: createRivalWorld().nations.map((n) => (n.id === id ? { ...n, ...over } : n)) });
const board = (w: RivalWorld, over: Partial<DiplomacyBoardState> = {}): DiplomacyBoardState => ({
    nations: w.nations, leader, selected: 'wu', scroll: 0, gold: 3200, season: 4, wanted: null, note: '', ...over,
});
const draw = (s: DiplomacyBoardState): UxItem[] => diplomacyBoard(1920, 1080, s, t).items;
const button = (items: UxItem[], name: string): Extract<UxItem, { k: 'button' }> | undefined => items.find((d): d is Extract<UxItem, { k: 'button' }> => d.k === 'button' && d.name === name);

function deps(start: RivalWorld, over: Partial<DiplomacyDeps> = {}): DiplomacyDeps & { now: () => RivalWorld; log: string[] } {
    let w = start;
    let gold = 3200;
    const log: string[] = [];
    return {
        world: () => w, setWorld: async (next) => { w = next; log.push('save'); }, gold: () => gold, food: () => 1850,
        spendGold: (n) => { if (gold < n) return false; gold -= n; log.push(`spend ${n}`); return true; },
        random: () => 0, season: () => 4, playerPower: () => 9999, recordAlliance: (id) => { log.push(`event ${id}`); },
        respondProposal: async (id, accept) => { const r = respondToRivalProposal(w, id, accept, 1850, 4); if (r.ok) w = r.world; return r; },
        now: () => w, log, ...over,
    };
}

export function createCoreUxDiplomacySuite(): TestSuite {
    const suite = new TestSuite('CoreUxDiplomacy（外交新畫面 PROG-2-12424）');

    suite.test('打開或換完東西時，選中的諸侯一定在頭像列裡', () => {
        const { nations } = world();
        for (const size of UX_TEST_SIZES) for (const { id } of nations) {
            const { items } = diplomacyBoard(size.w, size.h, board(world(), { selected: id, scroll: scrollTo(nations, id) }), t, size.insets);
            assert.isTrue(!!button(items, `BtnRival_${id}`), `${size.w}x${size.h} ${id}`);
        }
    });

    suite.test('交情不到 40：預設送禮，結盟變暗並寫原因；到 40 就改亮結盟', () => {
        const low = draw(board(world()));
        assert.equals('送禮給孫權', button(low, 'BtnRivalMain')?.label);
        assert.equals('黃金 1,000，交情變 35', button(low, 'BtnRivalMain')?.sub);
        assert.equals('交情要先到 40', button(low, 'BtnPickAlliance')?.sub);
        assert.isTrue(!!button(low, 'BtnPickAlliance')?.disabled);
        const high = board(world('wu', { relation: 50 }));
        assert.equals('找孫權結盟', button(draw(high), 'BtnRivalMain')?.label);
        assert.equals('送禮給孫權', button(draw({ ...high, wanted: 'gift' }), 'BtnRivalMain')?.label);
    });

    suite.test('不能做的原因都寫清楚', () => {
        const gift = (over: Partial<NationState>, gold = 3200) => giftBlock(rivalNation(world('wu', over), 'wu')!, gold);
        assert.equals(null, gift({}));
        assert.equals('hate', gift({ relation: -80 })?.kind);
        assert.equals('hate', gift({ relation: -80 }, 0)?.kind);
        assert.equals(800, gift({}, 200)?.n);
        assert.equals('max', gift({ relation: 100 })?.kind);
        assert.equals('war', gift({ atWar: true })?.kind);
        assert.equals('fallen', gift({ fallen: true })?.kind);
        const ally = (over: Partial<NationState>, id = 'wu') => allianceBlock(world(id, over), id, 4);
        assert.equals('refuses', ally({ relation: 90 }, 'lvbu')?.kind);
        assert.equals('allied', ally({ allied: true })?.kind);
        assert.equals('war', ally({ atWar: true, relation: 90 })?.kind);
        assert.equals(2, ally({ relation: 50, proposalBlockedUntil: 6 })?.n);
        assert.equals(3, ally({ relation: 50, rejoinBlockedUntil: 7 })?.n);
        const items = draw(board(world('wu', { atWar: true, relation: -100 })));
        assert.equals(undefined, button(items, 'BtnRivalMain'));
        assert.equals('正在打仗', button(items, 'BtnPickGift')?.sub);
    });

    suite.test('頭像列：14 位都捲得到，捲過頭會停在最後一排', () => {
        const shown = (scroll: number): string[] => draw(board(world(), { scroll })).flatMap((d) => (d.k === 'button' && d.name.startsWith('BtnRival_') ? [d.name.slice(9)] : []));
        const all = new Set([0, 1, 2, 3, 4, 99].flatMap(shown));
        assert.equals(NATION_DEFS.length, all.size);
        assert.equals(8, shown(0).length);
        assert.isTrue(shown(99).includes('kongrong'));
    });

    suite.test('送禮：扣一次錢、交情加 15、存檔；錢不夠什麼都不動', async () => {
        const d = deps(world());
        assert.equals(35, await giveGift(d, 'wu'));
        assert.equals('spend 1000,save', d.log.join());
        const poor = deps(world(), { gold: () => 999 });
        assert.equals(null, await giveGift(poor, 'wu'));
        assert.equals('', poor.log.join());
    });

    suite.test('結盟：答應記事件並存檔；沒答應 2 季內不能再問、交情不變', async () => {
        const yes = deps(world('wu', { relation: 50 }));
        const formed = await askAlliance(yes, 'wu');
        assert.isTrue(!!formed && formed !== 'refused' && formed.before === 50 && formed.after === 80 && formed.allies === 1);
        assert.equals('event wu,save', yes.log.join());
        const no = deps(world('wu', { relation: 50 }), { random: () => 0.9999 });
        assert.isTrue((await askAlliance(no, 'wu')) === 'refused');
        assert.equals(50, rivalNation(no.now(), 'wu')!.relation);
        assert.equals(2, allianceBlock(no.now(), 'wu', 4)?.n);
        assert.isTrue((await askAlliance(deps(world()), 'wu')) === null);
    });

    suite.test('使者：換糧寫清楚給什麼拿什麼；糧不夠不能答應；求盟答應後回結盟資料', async () => {
        const w = world('wu', { proposal: { kind: 'TRADE', giveGold: 300, askFood: 600 } });
        assert.equals(null, envoyView(world(), 0));
        const trade = envoyView(w, 1850)!;
        const items = envoyScene(1920, 1080, trade, leader('wu'), { gold: 3200, food: 1850 }, t).items;
        assert.equals('交情 −5', button(items, 'BtnEnvoyNo')?.sub);
        assert.isFalse(!!button(items, 'BtnEnvoyYes')?.disabled);
        const short = button(envoyScene(1920, 1080, envoyView(w, 100)!, leader('wu'), { gold: 0, food: 100 }, t).items, 'BtnEnvoyYes');
        assert.isTrue(!!short?.disabled && short.sub === '糧草還差 500');
        const d = deps(world('wu', { relation: 50, proposal: { kind: 'ALLIANCE' } }));
        const answer = await answerEnvoy(d, envoyView(d.now(), 1850)!, true);
        assert.equals(80, answer.formed?.after);
        assert.equals(null, envoyView(d.now(), 1850));
    });

    suite.test('換過君主就不講原本那位的台詞', () => {
        assert.equals(RIVAL_TEXT['ui.rival.ux.line.wu'], allianceLine('wu', 'sun-quan', t));
        assert.equals(RIVAL_TEXT['ui.rival.ux.line.any'], allianceLine('wu', 'sun-ce', t));
    });

    suite.test('手機、平板、電腦的橫直屏都不出界、不重疊、字與按鈕夠大', () => {
        const allied = { nationId: 'gongsunzan', before: 100, after: 100, allies: 3 };
        const errors = UX_TEST_SIZES.flatMap((size) => {
            const states = [
                board(world()), board(world('wu', { relation: 50 }), { gold: 1234567, note: '公孫瓚這次沒答應，2 季後再問。' }),
                board(world('wu', { atWar: true, relation: -100, troops: 123456, territories: 12 }), { scroll: 9 }), board(world('wu', { relation: 50, proposalBlockedUntil: 6 }), { gold: 0, selected: 'wu' }),
                ...['gongsunzan', 'lvbu'].map((selected) => board(world(selected, { relation: -10 }), { selected })),
            ];
            const screens = [
                ...states.map((s) => diplomacyBoard(size.w, size.h, s, t, size.insets)),
                alliedScene(size.w, size.h, allied, leader('gongsunzan'), t, size.insets),
                ...[{ kind: 'TRADE' as const, giveGold: 300, askFood: 600 }, { kind: 'ALLIANCE' as const }].flatMap((proposal) => [0, 99999].map((food) =>
                    envoyScene(size.w, size.h, envoyView(world('gongsunzan', { proposal }), food)!, leader('gongsunzan'), { gold: 1234567, food }, t, size.insets))),
            ];
            return screens.flatMap(({ frame, items }) => checkUxScreen(size, frame, items));
        });
        assert.equals('', [...new Set(errors)].join('\n'));
    });

    suite.test('第二年起提示可求盟、交情最高的國；第一年與沒人達標不提', () => {
        const w: RivalWorld = { nations: createRivalWorld().nations.map((n) => ({ ...n, relation: n.id === 'wu' ? 80 : n.id === 'shu' ? 60 : 0 })) };
        assert.equals(null, allyHintNation(w, 3));
        const got = allyHintNation(w, 4);
        assert.isTrue(!!got);
        assert.equals('wu', got);
        assert.equals(null, allianceBlock(w, 'shu', 4));
        assert.equals(null, allyHintNation({ nations: w.nations.map((n) => ({ ...n, relation: 0 })) }, 4));
    });

    suite.test('結盟解圍要說一聲：只列真的解除的城；沒圍城就沒有這句、版面不變', async () => {
        let sieges = [{ cityId: 'wan', nationId: 'wu' }, { cityId: 'xiangyang', nationId: 'wu' }, { cityId: 'xiangyang', nationId: 'wei' }];
        const d = deps(world('wu', { relation: 50 }), {
            sieges: () => sieges, cityName: (id) => ({ wan: '宛', xiangyang: '襄陽' } as Record<string, string>)[id],
            setWorld: async () => { sieges = sieges.filter((s) => s.nationId !== 'wu'); },
        });
        const formed = await askAlliance(d, 'wu');
        assert.isTrue(!!formed && formed !== 'refused');
        const texts = (v: unknown): string[] => alliedScene(1920, 1080, v as never, leader('wu'), t).items.flatMap((i) => (i.k === 'text' ? [i.text] : []));
        assert.isTrue(texts(formed).includes('孫權退兵，宛的圍城解除了'), texts(formed).join('｜'));
        const calm = await askAlliance(deps(world('wu', { relation: 50 }), { sieges: () => [] }), 'wu');
        const plain = await askAlliance(deps(world('wu', { relation: 50 })), 'wu');
        assert.isFalse(texts(calm).some((x) => x.includes('圍城')));
        assert.equals(JSON.stringify(alliedScene(390, 844, plain as never, leader('wu'), t)), JSON.stringify(alliedScene(390, 844, calm as never, leader('wu'), t)));
    });

    suite.test('答應使者結盟也算解圍', async () => {
        let sieges = [{ cityId: 'wan', nationId: 'wu' }];
        const d = deps(world('wu', { relation: 50, proposal: { kind: 'ALLIANCE' } }), { sieges: () => sieges, cityName: () => '宛' });
        const respond = d.respondProposal;
        d.respondProposal = async (id, ok) => { const r = await respond(id, ok); sieges = []; return r; };
        const answer = await answerEnvoy(d, envoyView(d.now(), 1850)!, true);
        assert.equals('宛', answer.formed?.lifted?.join());
    });

    suite.test('解圍句在手機橫直屏放得下（三座城）', () => {
        const v = { nationId: 'gongsunzan', before: 40, after: 70, allies: 1, lifted: ['虎牢關', '襄陽', '下邳'] };
        const errors = UX_TEST_SIZES.flatMap((size) => { const s = alliedScene(size.w, size.h, v, leader('gongsunzan'), t, size.insets); return checkUxScreen(size, s.frame, s.items); });
        assert.equals('', [...new Set(errors)].join('\n'));
    });

    const texts = (items: UxItem[]): string[] => items.flatMap((i) => (i.k === 'text' ? [i.text] : []));

    suite.test('圍你的那一家：格上有標、選到時寫是哪座城；講和後立刻消失', () => {
        let sieges = [{ cityId: 'wan', nationId: 'wu' }];
        const d = deps(world(), { sieges: () => sieges, cityName: () => '宛' });
        const on = texts(draw(board(world(), { besieged: besiegedByNation(d) })));
        assert.isTrue(on.includes('圍你的城') && on.includes('正在圍攻你的城：宛'), on.join('｜'));
        const other = texts(draw(board(world(), { selected: 'shu', besieged: besiegedByNation(d), marks: { wu: '有敵意' } })));
        assert.isTrue(other.includes('圍你的城') && !other.includes('有敵意') && !other.some((x) => x.startsWith('正在圍攻')), other.join('｜'));
        sieges = [];
        assert.equals(undefined, besiegedByNation(d));
        assert.equals(JSON.stringify(draw(board(world()))), JSON.stringify(draw(board(world(), { besieged: besiegedByNation(d) }))));
    });

    suite.test('求盟提示推到圍城者時講明；選著圍城者時不被別的提示蓋掉', () => {
        const name = (id: string): string => leader(id).name;
        assert.equals('孫權正在圍攻你，結盟成功就會退兵。', openingNote('wu', 'shu', { wu: ['宛'] }, name, t));
        assert.equals('', openingNote('shu', 'wu', { wu: ['宛'] }, name, t));
        assert.equals('可以求盟、交情最好的是劉備。', openingNote('shu', 'wu', undefined, name, t));
        assert.equals('', openingNote(null, 'wu', { wu: ['宛'] }, name, t));
    });

    suite.test('圍城標記與字句在各種螢幕放得下', () => {
        const besieged = { wu: ['虎牢關', '襄陽', '下邳', '宛'], gongsunzan: ['宛'] };
        const errors = UX_TEST_SIZES.flatMap((size) => [
            board(world(), { besieged }), board(world('wu', { relation: 50 }), { besieged, intel: '打聽消息' }),
            board(world(), { besieged, note: openingNote('gongsunzan', 'wu', besieged, (id) => leader(id).name, t) }),
        ].flatMap((s) => { const { frame, items } = diplomacyBoard(size.w, size.h, s, t, size.insets); return checkUxScreen(size, frame, items); }));
        assert.equals('', [...new Set(errors)].join('\n'));
    });

    suite.test('翻譯申請檔與備援表同值', () => {
        const root = path.join(__dirname, '..');
        const asked = (JSON.parse(fs.readFileSync(path.join(root, 'i18n-requests/PROG-2-12424.json'), 'utf8')) as { requests: { key: string; zhTW: string }[] }).requests;
        // 主檔沒有的鍵看分檔（天下征戰 S0 的鍵放在 parts/CONQUEST）
        const known = Object.assign({}, ...['parts/CONQUEST.zh-TW.json', 'zh-TW.json'].map((f) => JSON.parse(fs.readFileSync(path.join(root, 'assets/resources/i18n', f), 'utf8')))) as Record<string, string>;
        const want = new Map(asked.map((r) => [r.key, r.zhTW]));
        for (const name of ['ally-hint-1228b', 'false-intel-estimate-r16', 'personal-sortie', 'PROG-retake-city-1228', '1228-f-diplo-letter-ui', 'PROG-siege-notice']) {
            const later = (JSON.parse(fs.readFileSync(path.join(root, `i18n-requests/${name}.json`), 'utf8')) as { requests: { key: string; zhTW: string }[] }).requests;
            for (const r of later) want.set(r.key, r.zhTW);
        }
        for (const [key, text] of Object.entries(RIVAL_TEXT)) assert.equals(text, want.get(key) ?? known[key], key);
    });

    return suite;
}
