// @spec-source → 酒館店主與路人對未成年當家邀酒：改請喝茶，成年照舊
import { TestSuite, assert } from './TestRunner';
import { isMarkedLine, isNpcLineBlocked, mentionsBrew, setHouseholdAdultSource, teaLineFor } from '../assets/scripts/core/systems/AdultGate';
import { PasserbyLineService } from '../assets/scripts/core/dialogue/PasserbyLineService';
import teaJson from '../assets/resources/data/minor-tea-lines.json';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('fs') as typeof import('fs');

const DIR = 'assets/resources/data/dialogue';

export function createMinorTeaLinesSuite(): TestSuite {
    const suite = new TestSuite('MinorTeaLines（邀酒改請茶）');
    const lines = Object.entries(teaJson.lines as Record<string, string>);

    suite.test('每一句原句都在路人台詞裡、是會被擋的句子；改後不再講酒', () => {
        const pool = ['npc-pool-1217', 'npc-pool/zh-TW', 'npc-pool/zh-CN']
            .map((d) => fs.readdirSync(`${DIR}/${d}`).filter((f) => f.endsWith('.json')).map((f) => fs.readFileSync(`${DIR}/${d}/${f}`, 'utf8')).join('')).join('');
        for (const [before, after] of lines) {
            assert.isTrue(pool.includes(JSON.stringify(before)), before);
            assert.isTrue(isMarkedLine(before), before);
            assert.isTrue(!isMarkedLine(after) && !mentionsBrew(after), after);
        }
    });

    suite.test('當家未成年或年齡不明改請茶；成年照原句', async () => {
        const [before, after] = ['這位客官面善，坐下喝一杯？', '這位客官面善，坐下喝杯茶？'];
        const make = () => new PasserbyLineService({
            loader: { load: async () => ({ p: { normal: { greet: [before] } } }), release: () => undefined },
            locale: () => 'en', random: () => 0, blocked: isNpcLineBlocked, substitute: teaLineFor,
        });
        const say = async (): Promise<string | null> => {
            const service = make();
            service.open();
            return service.line({ id: 'x', occupation: 'tavern_owner', seed: 0 }, 'greet', 'normal');
        };
        try {
            for (const source of [null, () => false]) {
                setHouseholdAdultSource(source);
                assert.equals(after, await say());
            }
            setHouseholdAdultSource(() => true);
            assert.equals(before, await say());
        } finally {
            setHouseholdAdultSource(null);
        }
    });

    suite.test('沒寫酒字的酒話、撩人拼酒腔、醉客：未成年不出聲，成年照舊', async () => {
        const say = async (occupation: string, text: string): Promise<string | null> => {
            const service = new PasserbyLineService({
                loader: { load: async () => ({ p: { normal: { greet: [text] } } }), release: () => undefined },
                locale: () => 'en', random: () => 0, blocked: isNpcLineBlocked, substitute: teaLineFor,
            });
            service.open();
            return service.line({ id: 'x', occupation, seed: 0 }, 'greet', 'normal');
        };
        const rows: [string, string][] = [
            ['tavern_owner', '來得巧，剛溫好一壺，算你便宜點。'],
            ['tavern_owner', '哎，好久沒見了，還欠我兩壺呢！'],
            ['tavern_owner', '客官，一壺才三十文，划算吧！'],
            ['tavern_owner', '客官慢走，下回來我再留一壺好的給你。'],
            ['drunkard', '小哥，你笑一個，我就請你喝酒！'],
            ['drunkard', '別回頭啊，回頭就得陪我再喝三杯！'],
            ['drunkard', '來，陪我說兩句，我酒還沒說完！'],
            ['drunkard', '路滑，我扶著牆走，穩當些。'],
        ];
        try {
            setHouseholdAdultSource(() => false);
            for (const [who, text] of rows) assert.equals(null, await say(who, text), text);
            setHouseholdAdultSource(() => true);
            for (const [who, text] of rows) assert.equals(text, await say(who, text));
        } finally {
            setHouseholdAdultSource(null);
        }
    });

    return suite;
}
