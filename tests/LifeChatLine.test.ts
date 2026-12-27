/**
 * LifeChatLine.test.ts — 大街閒聊先說本人台詞、交情分段、不重複、跟語系走。
 */
import { setActualAgeSource } from '../assets/scripts/core/systems/AdultGate';
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import { asAdults } from './AdultFixture';
import { LifeChatVoice, pickChatLine } from '../assets/scripts/core/life/LifeChatLine';
import stagesJson from '../assets/resources/data/affinity-line-stages.json';
import type { AffinityStageTable } from '../assets/scripts/core/dialogue/AffinityLineService';

const DATA = path.join(__dirname, '..', 'assets', 'resources');
const read = (p: string): any => JSON.parse(fs.readFileSync(path.join(DATA, `${p}.json`), 'utf8'));

function voice(locale: { now: string }) {
    const held: string[] = [];
    const v = new LifeChatVoice({
        loader: {
            load: async (p: string) => { held.push(p); return read(p); },
            release: (p: string) => { held.splice(held.indexOf(p), 1); },
        },
        locale: () => locale.now,
        stages: (stagesJson as unknown as { stages: AffinityStageTable }).stages,
        random: () => 0,
    });
    return { v, held };
}

export function createLifeChatLineSuite(): TestSuite {
    const suite = new TestSuite('LifeChatLine');

    suite.test('關羽大街閒聊挑到本人句，各交情段取各段', async () => {
        const { v } = voice({ now: 'zh-TW' });
        await v.prepare();
        const greet = read('data/affinity-lines/zh-TW/greet')['guan-yu'];
        assert.equals(greet.stranger[0], v.line('guan-yu', 'chat', 0)!);
        assert.equals(greet.friend[0], v.line('guan-yu', 'chat', 60)!);
    });

    suite.test('R13 抽六位（含孫魯班）：大街閒聊挑到的是本人台詞', async () => {
        const { v } = voice({ now: 'zh-TW' });
        await v.prepare();
        const books = ['greet', 'request', 'thanks'].map((k) => read(`data/affinity-lines/zh-TW/${k}`));
        const linesOf = (id: string): string[] => books.flatMap((b) => Object.values(b[id] ?? {}).flat() as string[]);
        const ids = ['sun-lu-ban', 'guan-yu', 'zhang-fei', 'cao-cao', 'zhuge-liang', 'sun-quan'];
        for (const id of ids) {
            const others = new Set(ids.filter((o) => o !== id).flatMap(linesOf));
            for (const friendship of [0, 60]) {
                const said = v.line(id, 'chat', friendship);
                assert.isTrue(!!said && linesOf(id).includes(said), `${id} ${said}`);
                assert.isFalse(others.has(said!), `${id} 說了別人的句子 ${said}`);
            }
        }
    });

    suite.test('R13 大街接線：nextChatLine 先說本人台詞，沒有才用通用句', () => {
        const scene = fs.readFileSync(path.join(__dirname, '../assets/scripts/ui/life/cocos/LifeProtoScene.ts'), 'utf8');
        const body = (name: string): string => {
            const i = scene.indexOf(`private ${name}(`);
            return i < 0 ? '' : scene.slice(i, scene.indexOf('\n    }', i));
        };
        assert.isTrue(body('nextChatLine').includes("return this.ownLine(this.realIdOfActor(a.id), 'chat') ?? this.t(actorChatKey(a.id, n));"));
        assert.isTrue(body('ownLine').includes('return this.chatVoice.line(realId, occasion, FriendshipService.getInstance().get(realId));'));
    });

    suite.test('同一位短時間不重複', async () => {
        const { v } = voice({ now: 'zh-TW' });
        await v.prepare();
        const said = [0, 1, 2, 3, 4].map(() => v.line('guan-yu', 'chat', 0)!);
        assert.equals(5, new Set(said).size, said.join('/'));
        assert.equals(null, pickChatLine([{ weight: 1, lines: ['甲'] }], ['甲']));
        assert.equals(null, pickChatLine([{ weight: 1, lines: ['life.street.chat.0'] }], []));
    });

    suite.test('只載目前語系；換語系不混語言，釋放後歸零', async () => {
        const locale = { now: 'zh-TW' };
        const { v, held } = voice(locale);
        await v.prepare();
        locale.now = 'en';
        assert.equals(null, v.line('guan-yu', 'chat', 0));
        await v.prepare();
        assert.isTrue(held.length === 4 && held.every((p) => /[/]en([/]|$)/.test(p)), held.join(','));
        assert.equals(read('data/affinity-lines/en/greet')['guan-yu'].stranger[0], v.line('guan-yu', 'chat', 0)!);
        const loading = v.prepare();
        v.release();
        await loading;
        assert.equals(0, held.length, held.join(','));
    });

    suite.test('兩人搭話成對說；沒本人台詞回 null', async () => {
        const { v } = voice({ now: 'zh-TW' });
        await v.prepare();
        const pairs = read('data/pair-dialogues/zh-TW').data;
        const key = Object.keys(pairs)[0];
        const [a, b] = key.split('__');
        setActualAgeSource(() => 30); // 這條測台詞內容，年齡另見 AdultGate.test
        try {
            assert.equals(pairs[key].lines[0].A, v.duo(a, b, 0, 0)!);
            assert.equals(pairs[key].lines[0].B, v.duo(b, a, 1, 0)!);
        } finally { setActualAgeSource(null); }
        assert.equals(null, v.line('nobody', 'chat', 0));
    });

    return asAdults(suite); // 這組測台詞內容，年齡另見 MinorLineGate.test
}
