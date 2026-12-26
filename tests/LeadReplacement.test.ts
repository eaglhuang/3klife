import { bindAvatarTalk, unbindAvatarTalk } from '../assets/scripts/ui/core/AvatarTalkBubble';
/**
 * 主將永久離場後自動換人：被擒／投敵／贖回／沒人可換／傭兵不接任。
 */
import * as fs from 'fs';
import { Node, Sprite } from 'cc';
import { ServiceLoader } from '../assets/scripts/core/managers/ServiceLoader';
import { assert, TestSuite } from './TestRunner';
import { Faction } from '../assets/scripts/core/config/Constants';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import type { GeneralCaptureRecord } from '../assets/scripts/core/systems/GeneralCaptivity';
import { createRivalWorld } from '../assets/scripts/core/systems/RivalNations';
import { formatTallyLine } from '../assets/scripts/core/systems/TallyLineSpec';

function person(id: string, over: Record<string, unknown> = {}): GeneralConfig {
    return {
        id, name: id, faction: 'shu', gender: '男', age: 30, hp: 1000, vitality: 100, maxVitality: 100,
        str: 80, int: 60, lea: 70, pol: 50, cha: 60, luk: 40, generalFame: 0, generalRank: 0, ...over,
    } as unknown as GeneralConfig;
}

const CAPTURE: GeneralCaptureRecord = {
    capturedFaction: Faction.Player, capturedGeneralId: 'g-1', capturedTemplateId: null,
    captorGeneralId: null, captorTemplateId: 'lu-bu', cause: 'troop', tutorial: false, turn: 3,
};

/** 主將 g-1 戰敗被呂布擒；rolls 決定君主怎麼處置 */
async function captureLead(others: GeneralConfig[], rolls: number[]): Promise<GameSession> {
    const session = new GameSession(5);
    session.setRosterStore(new InMemoryRosterStore([person('g-1'), ...others]));
    session.setGeneralTemplates([person('lu-bu', { cha: 90, luk: 80 })]);
    const world = createRivalWorld();
    await session.setRivals({ nations: world.nations.map((n) => (n.id === 'lvbu' ? { ...n, relation: -30 } : n)) });
    assert.isTrue(await session.setLeadGeneral('g-1'));
    let i = 0;
    session.setRandomSource(() => (i < rolls.length ? rolls[i++] : 0.99));
    await session.recordBattle(['g-1'], 'enemy-win', { stageId: 's1', generalCaptures: [CAPTURE] });
    return session;
}

const IMPRISON = [0.5, 0.9, 0.9];
const notices = (session: GameSession): string[] => session.consumeTallyNotices().filter((line) => line.includes('主將改由'));

// eslint-disable-next-line @typescript-eslint/no-var-requires
const { LobbyHallScreenBinder } = require('../assets/scripts/ui/core/LobbyHallScreenBinder');

export function createLeadReplacementSuite(): TestSuite {
    const suite = new TestSuite('LeadReplacement (主將沒了自動換人)');

    suite.test('被關押：改由統率最高且能出戰的人接任，告知一次', async () => {
        const session = await captureLead([person('low', { lea: 40 }), person('high', { lea: 90 }), person('tired', { lea: 99, vitality: 0 })], IMPRISON);
        assert.equals('high', session.leadGeneralId);
        assert.equals('主將改由high擔任。', notices(session).join());
    });

    suite.test('斬首、投敵：一樣換人', async () => {
        assert.equals('b', (await captureLead([person('b')], [0.01])).leadGeneralId);
        assert.equals('b', (await captureLead([person('b')], [0.5, 0.01])).leadGeneralId);
    });

    suite.test('原主將索回後不搶回主將位置，仍可出戰', async () => {
        const session = await captureLead([person('b')], IMPRISON);
        const world = createRivalWorld();
        await session.setRivals({ nations: world.nations.map((n) => (n.id === 'lvbu' ? { ...n, relation: 80 } : n)) });
        assert.isTrue((await session.ransomCaptive('g-1')).ok);
        assert.equals('b', session.leadGeneralId);
        assert.isTrue(session.getDeployableGenerals().some((g) => g.id === 'g-1'));
    });

    suite.test('只剩暫時走不開的人：仍接任；傭兵、未結業不接任；沒人就清空且不告知', async () => {
        assert.equals('tired', (await captureLead([person('tired', { vitality: 0 })], IMPRISON)).leadGeneralId);
        const none = await captureLead([person('hired', { isMercenary: true }), person('mentor', { isMentorCard: true })], IMPRISON);
        assert.isTrue(none.leadGeneralId === null);
        assert.equals(0, notices(none).length);
    });

    suite.test('舊存檔主將空著：進大廳補一次；之後自己取消不再補', async () => {
        const session = new GameSession(5);
        session.setRosterStore(new InMemoryRosterStore([person('g-2', { lea: 60 }), person('g-3', { lea: 90 })]));
        assert.isTrue(session.leadGeneralId === null);
        const line = await session.fillVacantLead();
        assert.equals('g-3', session.leadGeneralId);
        assert.equals('g-3', String(line?.args?.[0]));
        await session.setLeadGeneral(null);
        assert.isTrue(await session.fillVacantLead() === null);
        assert.isTrue(session.leadGeneralId === null);
    });

    suite.test('補主將：原本有主將不動；沒人可接不提示；大廳進場有接線', async () => {
        const held = new GameSession(5);
        held.setRosterStore(new InMemoryRosterStore([person('g-2'), person('g-3', { lea: 90 })]));
        await held.setLeadGeneral('g-2');
        assert.isTrue(await held.fillVacantLead() === null);
        assert.equals('g-2', held.leadGeneralId);
        const empty = new GameSession(5);
        empty.setRosterStore(new InMemoryRosterStore([]));
        assert.isTrue(await empty.fillVacantLead() === null);
        const lobby = fs.readFileSync('assets/scripts/ui/scenes/LobbyScene.ts', 'utf8');
        assert.isTrue(lobby.includes('void this._fillVacantLead();'));
        assert.isTrue(/_isNewPlayer \|\| this\._isOpeningInProgress\(\)\) return;\s+try \{\s+const line = await services\(\)\.session\.fillVacantLead/.test(lobby));
    });

    suite.test('點名牌：大廳畫面把點擊交給宿主', () => {
        const root = new Node('LobbyHallScreen');
        const box = new Node('LobbyHallScreen_div_5');
        root.children.push(box);
        let taps = 0;
        new LobbyHallScreenBinder(root, {
            themeConfig: null, fxConfig: null,
            onAdvanceSeason: () => undefined, onDock: () => undefined,
            onNameplate: () => { taps += 1; },
        });
        box.emit(Node.EventType.TOUCH_END);
        assert.equals(1, taps);
        const lobby = fs.readFileSync('assets/scripts/ui/scenes/LobbyScene.ts', 'utf8');
        assert.isTrue(/onNameplate: \(\) => \{[\s\S]{0,200}_openSortieSetupFromLobby\(\)/.test(lobby));
    });

    suite.test('沒有主將時，名牌旁不留上一位主將的頭像', () => {
        const root = new Node('LobbyHallScreen');
        const node = new Node('skinLayer_LobbyHallScreen_img_1');
        const sprite = node.addComponent(Sprite);
        sprite.spriteFrame = {} as never;
        root.children.push(node);
        const binder = new LobbyHallScreenBinder(root, {
            themeConfig: null, fxConfig: null, onAdvanceSeason: () => undefined, onDock: () => undefined,
        });
        binder._leadAvatarId = 'g-1';
        const original = ServiceLoader.getInstance;
        ServiceLoader.getInstance = (() => ({ session: { leadGeneralId: null } })) as never;
        try { binder._syncLeadAvatar(); } finally { ServiceLoader.getInstance = original; }
        assert.isTrue(sprite.spriteFrame === null);
    });

    suite.test('主將頭像點了會說話；主將空缺時解除', () => {
        const src = fs.readFileSync('assets/scripts/ui/core/LobbyHallScreenBinder.ts', 'utf8');
        const sync = src.slice(src.indexOf('private _syncLeadAvatar('), src.indexOf('private _clearLeadAvatar('));
        assert.isTrue(sync.includes('bindAvatarTalk(sprite.node, leadId);'));
        const node = new Node('face');
        bindAvatarTalk(node, 'g-1');
        unbindAvatarTalk(node);
        let asked = 0;
        const original = ServiceLoader.getInstance;
        ServiceLoader.getInstance = (() => { asked += 1; throw new Error('不該說話'); }) as never;
        try { node.emit(Node.EventType.TOUCH_END); } finally { ServiceLoader.getInstance = original; }
        assert.equals(0, asked);
    });

    suite.test('接線：大廳沒主將顯示「請選主將」，申請檔有兩個新鍵', () => {
        const lobby = fs.readFileSync('assets/scripts/ui/scenes/LobbyScene.ts', 'utf8');
        assert.equals(2, lobby.split("tr('ui.lobby.lead.choose', '請選主將')").length - 1);
        const requests = fs.readFileSync('i18n-requests/cloud-d-lead-replace.json', 'utf8');
        assert.isTrue(requests.includes('ui.lobby.lead.replaced') && requests.includes('ui.lobby.lead.choose'));
    });

    return suite;
}
