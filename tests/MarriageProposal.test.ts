/**
 * MarriageProposal.test.ts — 名門求親（PROG-2-1811）
 *
 * 鎖住：門第與對象條件、年末才提親、回覆結果、存讀檔、彈窗節點對得上版面。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import {
    buildSuitorGeneral, marriageAcceptLabel, marriageProposalLine, marriageSuitorLine, marriageTargetOf,
    normalizeMarriageProposal, rollMarriageProposal, type MarriageProposal,
} from '../assets/scripts/core/systems/MarriageProposal';
import { marriageProposalLayout } from '../assets/scripts/ui/core/MarriageProposalLayout';
import { MarriageProposalPopupController } from '../assets/scripts/ui/core/MarriageProposalPopupController';
import { isFemale, isMale } from '../assets/scripts/core/systems/BreedingSystem';
import { BloodlineGraph } from '../assets/scripts/core/services/BloodlineGraph';
import { BreedingService } from '../assets/scripts/core/services/BreedingService';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';

const person = (id: string, gender: string, age: number, ep: number, extra: Record<string, unknown> = {}): GeneralConfig => ({
    id, name: `趙${id}`, faction: 'player', gender, age, ep, role: 'Combat', fatherId: 'founder', ...extra,
} as unknown as GeneralConfig);

function proposalOf(roster: GeneralConfig[], tier: 0 | 1 | 2 | 3 = 2): MarriageProposal | null {
    return rollMarriageProposal(roster, tier, 'suitor-1', () => 0);
}

function build(roster: GeneralConfig[], tier: number): { session: GameSession; store: InMemoryRosterStore } {
    const session = new GameSession();
    const store = new InMemoryRosterStore(roster);
    session.setRosterStore(store);
    session.setSaveService(new PlayerSaveService(new MemoryStorageAdapter()));
    session.setRandomSource(() => 0);
    (session as unknown as { _clanTier: number })._clanTier = tier;
    // 提親要有成年當家
    (session as unknown as { _leadGeneralId: string | null })._leadGeneralId = roster.find((g) => (g.age ?? 0) >= 18)?.id ?? null;
    return { session, store };
}

function setProposal(session: GameSession, proposal: MarriageProposal | null): void {
    (session as unknown as { _marriageProposal: MarriageProposal | null })._marriageProposal = proposal;
}

function collectIds(node: { id?: string; children?: unknown[] }, out: Set<string>): Set<string> {
    if (node.id) out.add(node.id);
    for (const c of node.children ?? []) collectIds(c as { id?: string; children?: unknown[] }, out);
    return out;
}

export function createMarriageProposalSuite(): TestSuite {
    const suite = new TestSuite('MarriageProposal (名門求親 PROG-2-1811)');

    suite.test('門第未達郡望不提親', () => {
        const roster = [person('a', '男', 20, 50)];
        assert.equals(null, proposalOf(roster, 1));
        assert.isTrue(proposalOf(roster, 2) !== null);
        assert.isTrue(proposalOf(roster, 3) !== null);
    });

    suite.test('對象是適齡未婚的子嗣，EP 高者優先', () => {
        const roster = [
            person('kid', '男', 10, 99),
            person('wed', '男', 20, 98, { breedingCount: 1 }),
            person('outsider', '男', 20, 97, { fatherId: '', motherId: '' }),
            person('low', '男', 20, 50),
            person('high', '女', 20, 60),
        ];
        assert.equals('high', marriageTargetOf(roster)?.id ?? '');
        assert.equals(null, marriageTargetOf([person('kid', '男', 10, 99)]));
    });

    suite.test('對象性別與提親子弟相反', () => {
        assert.equals('女', proposalOf([person('a', '男', 20, 50)])?.suitor.gender ?? '');
        assert.equals('男', proposalOf([person('a', '女', 20, 50)])?.suitor.gender ?? '');
    });

    suite.test('高門的聘禮與對象都比郡望好', () => {
        const low = proposalOf([person('a', '男', 20, 50)], 2) as MarriageProposal;
        const high = proposalOf([person('a', '男', 20, 50)], 3) as MarriageProposal;
        assert.isTrue(high.giftGold > low.giftGold);
        assert.isTrue(high.suitor.ep > low.suitor.ep);
        assert.isTrue(high.suitor.str > low.suitor.str);
    });

    suite.test('句子只有公開資訊，同姓時標出', () => {
        const proposal = proposalOf([person('a', '男', 20, 50, { name: '王統' })]) as MarriageProposal;
        assert.equals('太原王氏遣媒人攜重禮上門，願以王蘭與王統結親。', marriageProposalLine(proposal));
        assert.equals('應允：王蘭嫁入我門', marriageAcceptLabel(proposal));
        const line = marriageSuitorLine(proposal);
        assert.isTrue(line.indexOf('鄉評風聞') >= 0);
        assert.isTrue(line.indexOf('同宗同姓：皆為王氏') >= 0);
        assert.isTrue(marriageSuitorLine(proposalOf([person('a', '男', 20, 50)]) as MarriageProposal).indexOf('同宗同姓') < 0);
        assert.equals('應允：王彥入贅我門', marriageAcceptLabel(proposalOf([person('a', '女', 20, 50)]) as MarriageProposal));
    });

    suite.test('對象進名冊後可以結緣：滿年齡、性別正確', () => {
        const female = buildSuitorGeneral(proposalOf([person('a', '男', 20, 50)]) as MarriageProposal);
        const male = buildSuitorGeneral(proposalOf([person('a', '女', 20, 50)]) as MarriageProposal);
        assert.isTrue(isFemale(female));
        assert.isTrue(isMale(male));
        assert.isTrue((female.age ?? 0) >= 16);
    });

    suite.test('年末且門第足夠才提親，其他季不提親', async () => {
        const { session } = build([person('a', '男', 30, 50)], 2);
        const seasons: Array<boolean> = [];
        for (let i = 0; i < 4; i++) {
            await session.advanceSeason();
            seasons.push(session.marriageProposal !== null);
        }
        assert.equals('false,false,false,true', seasons.join());
    });

    suite.test('舊的提親沒回覆，下個年末不擲新的也不清掉', async () => {
        const roster = [person('a', '男', 30, 50)];
        const { session } = build(roster, 2);
        const old = proposalOf(roster) as MarriageProposal;
        setProposal(session, old);
        for (let i = 0; i < 4; i++) await session.advanceSeason();
        assert.equals(old, session.marriageProposal);
    });

    suite.test('門第不足時年末也不提親', async () => {
        const { session } = build([person('a', '男', 30, 50)], 1);
        for (let i = 0; i < 4; i++) await session.advanceSeason();
        assert.equals(null, session.marriageProposal);
    });

    suite.test('對象過世、離開名冊或已成家：作廢並通知；應允不收人不收錢；正常對象不動', async () => {
        for (const spoil of ['dead', 'gone', 'married', 'bred'] as const) {
            const roster = [person('a', '男', 20, 50), person('z', '男', 40, 10)];
            const { session, store } = build(roster, 2);
            setProposal(session, proposalOf([roster[0]]));
            assert.equals(null, session.voidStaleMarriageProposal());
            const swap = (list: GeneralConfig[]) => { (session as unknown as { _roster: unknown })._roster = new InMemoryRosterStore(list); };
            if (spoil === 'dead') swap([{ ...roster[0], status: 'dead' } as GeneralConfig, roster[1]]);
            else if (spoil === 'gone') swap([roster[1]]);
            else if (spoil === 'married') (session as unknown as { _isMarried: (id: string) => boolean })._isMarried = () => true;
            else swap([{ ...roster[0], breedingCount: 1 } as GeneralConfig, roster[1]]);
            let gold = 0;
            assert.isFalse((await session.respondMarriageProposal(true, (n) => { gold += n; })).ok, spoil);
            assert.equals(0, gold);
            assert.equals(null, session.marriageProposal);
            assert.isFalse(store.getAll().some((g) => g.id === 'suitor-1'));
        }
    });

    suite.test('配偶已滿：應允鈕不可按並寫原因，婉拒可按', () => {
        const proposal = proposalOf([person('a', '男', 20, 50)]);
        const view = new MarriageProposalPopupController({
            session: {
                marriageProposal: proposal, spouseSlotsFull: true, itemCount: () => 0, isStatProbed: () => false,
                probeStat: async () => false, respondMarriageProposal: async () => ({ ok: false }),
            },
            grantGold: () => undefined,
        }).getView();
        assert.isFalse(view.enabled.btnAcceptMp);
        assert.isTrue(view.enabled.btnDeclineMp);
        assert.equals('配偶名額已滿，只能婉拒。', view.texts.mpNotice);
    });

    suite.test('沒回就關掉：信箱留一則等回覆；回覆通道接著同一個彈窗', () => {
        const lobby = fs.readFileSync('assets/scripts/ui/scenes/LobbyScene.ts', 'utf8');
        assert.isTrue(lobby.includes("this._fileWaitingNote(['marriage'])"));
        assert.isTrue(lobby.includes("case 'marriage': this._openMarriageProposalPopupIfPending(); break;"));
    });

    suite.test('應允：對象進名冊、收聘禮、提親清掉', async () => {
        const roster = [person('a', '男', 20, 50)];
        const { session, store } = build(roster, 2);
        setProposal(session, proposalOf(roster));
        let gold = 0;
        const result = await session.respondMarriageProposal(true, (n) => { gold += n; });
        assert.isTrue(result.ok);
        assert.equals(500, gold);
        assert.isTrue(store.getAll().some((g) => g.id === 'suitor-1'));
        assert.equals(null, session.marriageProposal);
    });

    suite.test('婉拒：不進名冊、沒有聘禮；沒有提親時回覆無效', async () => {
        const roster = [person('a', '男', 20, 50)];
        const { session, store } = build(roster, 2);
        setProposal(session, proposalOf(roster));
        let gold = 0;
        assert.isTrue((await session.respondMarriageProposal(false, (n) => { gold += n; })).ok);
        assert.equals(0, gold);
        assert.lengthEquals(1, store.getAll());
        assert.isFalse((await session.respondMarriageProposal(true, (n) => { gold += n; })).ok);
        assert.equals(0, gold);
    });

    suite.test('存讀檔後還是同一筆提親', async () => {
        const roster = [person('a', '男', 20, 50)];
        const { session } = build(roster, 2);
        const adapter = new PlayerSaveService(new MemoryStorageAdapter());
        session.setSaveService(adapter);
        const proposal = proposalOf(roster) as MarriageProposal;
        setProposal(session, proposal);
        await session.save();
        const next = new GameSession();
        next.setRosterStore(new InMemoryRosterStore(roster));
        next.setSaveService(adapter);
        assert.isTrue(await next.load());
        assert.equals(proposal.suitor.name, next.marriageProposal?.suitor.name ?? '');
        assert.equals(proposal.giftGold, next.marriageProposal?.giftGold ?? 0);
    });

    suite.test('欄位不齊的存檔資料視同沒有提親', () => {
        const proposal = proposalOf([person('a', '男', 20, 50)]) as MarriageProposal;
        assert.equals(proposal.suitor.name, normalizeMarriageProposal(JSON.parse(JSON.stringify(proposal)))?.suitor.name ?? '');
        assert.equals(null, normalizeMarriageProposal(undefined));
        assert.equals(null, normalizeMarriageProposal({ ...proposal, giftGold: 'x' }));
        assert.equals(null, normalizeMarriageProposal({ ...proposal, suitor: { ...proposal.suitor, gender: '?' } }));
    });

    suite.test('彈窗：有提親顯示內容，回覆後顯示結果', async () => {
        const roster = [person('a', '男', 20, 50)];
        const { session } = build(roster, 2);
        setProposal(session, proposalOf(roster));
        const popup = new MarriageProposalPopupController({ session, grantGold: () => undefined });
        assert.isTrue(popup.hasPending());
        const before = popup.getView();
        assert.isTrue(before.actives.mpPanel);
        assert.equals('聘禮：黃金 500', before.texts.mpGift);
        assert.equals('稍後', before.texts.closeMpLabel);
        assert.isTrue(await popup.respond(true));
        const after = popup.getView();
        assert.isFalse(popup.hasPending());
        assert.isFalse(after.actives.mpPanel);
        assert.isFalse(after.actives.mpEmptyHint);
        assert.equals('王蘭 入我門下，收下聘禮黃金 500。', after.texts.mpNotice);
        assert.equals('關閉', after.texts.closeMpLabel);
    });

    suite.test('彈窗 view 的 key 都對得上版面節點', () => {
        const layout = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'assets/resources/ui-spec/layouts/marriage-proposal-main.json'), 'utf8'));
        const ids = collectIds(layout.root, new Set<string>());
        const { session } = build([], 2);
        const view = new MarriageProposalPopupController({ session, grantGold: () => undefined }).getView();
        for (const key of [...Object.keys(view.texts), ...Object.keys(view.actives), ...Object.keys(view.enabled)]) {
            assert.isTrue(ids.has(key), `layout 缺節點 ${key}`);
        }
    });

    suite.test('PROG-2-9193 Q2-A：Tier 3 高門求親保底 EP≥70、≥1 顆 2★ 因子、聘禮 +30%（1300）、相性 +2、固定種子一致與四語 i18n', () => {
        const roster = [person('a', '男', 20, 50)]; // 刻意不帶因子
        const p1 = rollMarriageProposal(roster, 3, 'suitor-hc-1', () => 0.25);
        const p2 = rollMarriageProposal(roster, 3, 'suitor-hc-1', () => 0.25);
        assert.isTrue(p1 !== null && p2 !== null);
        assert.equals(JSON.stringify(p1), JSON.stringify(p2), '同固定種子應產出完全一致的提親');
        assert.equals(1300, p1!.giftGold, 'Tier 3 基礎 1000 × 1.30 = 1300');
        assert.isTrue(p1!.suitor.ep >= 70, '高門候選保底 EP >= 70');
        assert.isTrue((p1!.heirloom?.level ?? 0) >= 2, '高門候選保底 >= 1 顆 2★ 因子');
        assert.equals(true, p1!.fromHighClanProposal);

        const suitor = buildSuitorGeneral(p1!);
        assert.isTrue((suitor.genes?.[0]?.level ?? 0) >= 2);
        const normalPartner = person('norm', '女', 20, 70, { str: suitor.str, int: suitor.int, lea: suitor.lea, pol: suitor.pol, cha: suitor.cha, luk: suitor.luk });
        const target = person('t1', '男', 20, 60);
        const graph = BloodlineGraph.getInstance();
        graph.clear();
        const store = new InMemoryRosterStore([target, suitor, normalPartner]);
        const breeding = new BreedingService(store, graph);
        const epWithHighClan = breeding.previewEp(target.id, suitor.id);
        const epWithNormal = breeding.previewEp(target.id, normalPartner.id);
        assert.equals(2, epWithHighClan.affinity - epWithNormal.affinity, '高門求親對象結緣相性應 +2');

        for (const locale of ['zh-TW', 'zh-CN', 'en', 'ja']) {
            const i18nPath = path.resolve(__dirname, `../assets/resources/i18n/${locale}.json`);
            const dict = JSON.parse(fs.readFileSync(i18nPath, 'utf8')) as Record<string, string>;
            assert.isTrue(typeof dict['ui.breed.tradition_seed'] === 'string' && dict['ui.breed.tradition_seed'].length > 0, `${locale} 缺 ui.breed.tradition_seed`);
            assert.isTrue(typeof dict['ui.breed.high_clan_proposal'] === 'string' && dict['ui.breed.high_clan_proposal'].length > 0, `${locale} 缺 ui.breed.high_clan_proposal`);
        }
    });

    suite.test('白瓷釉小窗版面：按鈕高 ≥ 44 css、內文 ≥ 16 css、按鈕字 ≥ 14 css、標籤 ≥ 12 css（1 css ≈ 2.88 design px）', () => {
        const CSS = 2.88;
        type N = { type?: string; id?: string; height?: number; styleSlot?: string; children?: N[] };
        const layout = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'assets/resources/ui-spec/layouts/marriage-proposal-main.json'), 'utf8')) as { root: N };
        const skin = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'assets/resources/ui-spec/skins/marriage-proposal-screen.skin.json'), 'utf8')) as {
            slots: Record<string, { fontSize?: number }>;
        };
        const walk = (node: N, cb: (n: N) => void): void => { cb(node); for (const c of node.children ?? []) walk(c, cb); };
        let buttons = 0;
        let labels = 0;
        walk(layout.root, (n) => {
            if (n.type === 'button') {
                buttons++;
                assert.isTrue((n.height ?? 0) >= 44 * CSS, `${n.id} 高度不足 44 css`);
            }
            if (n.type === 'label') {
                labels++;
                assert.isTrue(!!n.styleSlot && !!skin.slots[n.styleSlot], `${n.id} 的 styleSlot 不存在於皮膚`);
            }
        });
        assert.isTrue(buttons >= 5 && labels >= 8, '版面節點數不對');
        const minCss: Record<string, number> = { 'mp.label.body': 16, 'mp.label.button': 14, 'mp.label.stats': 12, 'mp.label.title': 12 };
        for (const [slot, css] of Object.entries(minCss)) {
            assert.isTrue((skin.slots[slot]?.fontSize ?? 0) >= css * CSS, `${slot} 字級不足 ${css} css`);
        }
    });

    suite.test('版面寬度：直版不超出可視寬、按鈕不重疊不小於 44 css；橫版不超高、應允婉拒並排', () => {
        for (const [w, h] of [[1123, 2430], [1080, 1920], [1920, 1080], [2340, 1080]]) {
            const { card, boxes } = marriageProposalLayout(w, h);
            assert.isTrue(card.w <= w - 64 && card.h <= h, `${w}x${h} 卡超出`);
            for (const [id, box] of Object.entries(boxes)) {
                assert.isTrue(Math.abs(box.x) + box.w / 2 <= card.w / 2, `${w}x${h} ${id} 左右超出`);
                if (id.startsWith('btn')) assert.isTrue(box.h >= 44 * 2.88 && box.w >= 44 * 2.88, `${id} 太小`);
            }
            assert.isTrue(card.h / 2 - (boxes.btnCloseMp.y + boxes.btnCloseMp.h / 2) >= 40, '標題列貼上緣');
            const accept = boxes.btnAcceptMp;
            const decline = boxes.btnDeclineMp;
            if (h > w) assert.isTrue(accept.y - accept.h / 2 >= decline.y + decline.h / 2);
            else assert.isTrue(accept.y === decline.y && accept.x + accept.w / 2 <= decline.x - decline.w / 2);
        }
    });

    return suite;
}
