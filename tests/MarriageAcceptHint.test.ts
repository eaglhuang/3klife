/**
 * MarriageAcceptHint.test.ts — 提親「應允」被未成年擋下時，按鈕要有回應（r45 fix4）
 *
 * 鎖住：當家未成年按應允 → 回 ok:false，且透過注入的 announce 說一句（用既有的 household_minor 鍵）；
 * 婉拒、成年應允、對象作廢都不出這句；大廳接線 announce 到 _showToast。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { rollMarriageProposal, type MarriageProposal } from '../assets/scripts/core/systems/MarriageProposal';
import { MarriageProposalPopupController } from '../assets/scripts/ui/core/MarriageProposalPopupController';
import { HOUSEHOLD_MINOR_TEXT } from '../assets/scripts/core/systems/AdultGate';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';

const read = (rel: string): string => fs.readFileSync(path.resolve(__dirname, '..', rel), 'utf8');

const person = (id: string, gender: string, age: number, ep: number): GeneralConfig => ({
    id, name: `趙${id}`, faction: 'player', gender, age, ep, role: 'Combat', fatherId: 'founder',
} as unknown as GeneralConfig);

/** 當家（lead）指定成年或未成年；提親對象固定是 a */
function setup(leadAge: number): { session: GameSession; proposal: MarriageProposal } {
    const roster = [person('a', '男', 20, 50), person('lead', '男', leadAge, 10)];
    const session = new GameSession();
    session.setRosterStore(new InMemoryRosterStore(roster));
    session.setSaveService(new PlayerSaveService(new MemoryStorageAdapter()));
    session.setRandomSource(() => 0);
    (session as unknown as { _clanTier: number })._clanTier = 2;
    (session as unknown as { _leadGeneralId: string | null })._leadGeneralId = 'lead';
    const proposal = rollMarriageProposal([roster[0]], 2, 'suitor-1', () => 0) as MarriageProposal;
    (session as unknown as { _marriageProposal: MarriageProposal | null })._marriageProposal = proposal;
    return { session, proposal };
}

export function createMarriageAcceptHintSuite(): TestSuite {
    const suite = new TestSuite('MarriageAcceptHint (未成年應允的提示 r45 fix4)');

    suite.test('當家未成年按應允：回 ok:false，提親留著，announce 說一句未滿 18', async () => {
        const { session } = setup(15);
        const said: string[] = [];
        const c = new MarriageProposalPopupController({ session: session as never, grantGold: () => undefined, announce: (t) => said.push(t) });
        assert.isFalse(await c.respond(true));
        assert.isTrue(c.hasPending());
        assert.equals(1, said.length, 'announce 應被呼叫一次');
        assert.equals(HOUSEHOLD_MINOR_TEXT, said[0]);
    });

    suite.test('婉拒不出這句；成年應允照常成功也不出', async () => {
        const minor = setup(15);
        const saidDecline: string[] = [];
        const c1 = new MarriageProposalPopupController({ session: minor.session as never, grantGold: () => undefined, announce: (t) => saidDecline.push(t) });
        assert.isTrue(await c1.respond(false));
        assert.equals(0, saidDecline.length);

        const adult = setup(30);
        const saidAccept: string[] = [];
        const c2 = new MarriageProposalPopupController({ session: adult.session as never, grantGold: () => undefined, announce: (t) => saidAccept.push(t) });
        assert.isTrue(await c2.respond(true));
        assert.equals(0, saidAccept.length);
    });

    suite.test('大廳接線：建立彈窗控制器時 announce 接到 _showToast', () => {
        const lobby = read('assets/scripts/ui/scenes/LobbyScene.ts');
        const start = lobby.indexOf('new MarriageProposalPopupController({');
        assert.isTrue(start >= 0, '找不到建立處');
        const block = lobby.slice(start, lobby.indexOf('});', start));
        assert.isTrue(/announce:\s*\(text\)\s*=>\s*this\._showToast\(text\)/.test(block), '缺 announce 接線');
    });

    return suite;
}
