/** 大廳點人台詞要過年齡閘：未滿 18 不講酒、婚嫁句 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { assert, TestSuite } from './TestRunner';
import { DialogueSystem } from '../assets/scripts/core/dialogue/DialogueSystem';
import { isMarkedLine, setActualAgeSource } from '../assets/scripts/core/systems/AdultGate';
import type { ChatBook } from '../assets/scripts/core/systems/HallChatLines';
import { lobbyLinesFromBook, type LobbyDialogueContext } from '../assets/scripts/core/systems/LobbyDialogueProvider';

const book = JSON.parse(readFileSync(join(__dirname, '../assets/resources/data/hall-map/hall-chat-lines.json'), 'utf8')) as ChatBook;
const context: LobbyDialogueContext = { friendship: 100, period: 'day', event: 'tap' };

export function createLobbyDialogueAgeGateSuite(): TestSuite {
    const suite = new TestSuite('大廳台詞年齡閘');
    suite.test('全部武將：未成年抽不到標記句，成年照常', () => {
        let marked = 0;
        try {
            for (const id of Object.keys(book.generals)) {
                setActualAgeSource(() => 16);
                const young = lobbyLinesFromBook(book, id, context);
                assert.isTrue(young.every((l) => !isMarkedLine(l.text)), id);
                setActualAgeSource(() => 20);
                marked += lobbyLinesFromBook(book, id, context).filter((l) => isMarkedLine(l.text)).length;
            }
        } finally {
            setActualAgeSource(null);
        }
        assert.isTrue(marked > 0, '底稿裡要有標記句，這個測試才有意義');
    });
    suite.test('六位少年 16 歲：點一下、任務自薦都還有話可說', () => {
        try {
            setActualAgeSource(() => 16);
            for (const id of ['zhao-yun', 'huang-yue-ying', 'guo-jia', 'cai-yan', 'lu-su', 'sun-shang-xiang']) {
                for (const event of ['tap', 'volunteer'] as const) {
                    const lines = lobbyLinesFromBook(book, id, { ...context, event });
                    assert.isTrue(lines.length > 0 && lines.every((l) => !isMarkedLine(l.text)), `${id}:${event}`);
                }
            }
        } finally {
            setActualAgeSource(null);
        }
    });

    suite.test('伺服器快取句與任務句：未成年不回酒話，成年照回', async () => {
        const wine = '別急著批公文，先陪我看看這壺新酒，醉了再談天下大事也不遲。';
        let cached: string | null = wine;
        const system = Object.create(DialogueSystem.prototype) as DialogueSystem;
        (system as unknown as { _requester: unknown })._requester = {
            peek: () => cached,
            fetch: async () => ({ kind: 'line', text: wine }),
        };
        try {
            setActualAgeSource(() => 16);
            assert.isTrue(system.cachedLine('guo-jia', 'lobby-idle') === null, 'cachedLine');
            assert.isTrue((await system.missionLine('guo-jia', 'x', 50)) === null, 'missionLine 快取');
            cached = null;
            assert.isTrue((await system.missionLine('guo-jia', 'x', 50)) === null, 'missionLine 中台');
            setActualAgeSource(() => 20);
            assert.equals(wine, await system.missionLine('guo-jia', 'x', 50));
            cached = wine;
            assert.equals(wine, system.cachedLine('guo-jia', 'lobby-idle')?.text);
        } finally {
            setActualAgeSource(null);
        }
    });

    return suite;
}
