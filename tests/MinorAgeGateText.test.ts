/** 未滿 18（含年齡不明）：季紀事軼事、舊卷軸顯示、舉手提案、趣味劇場句都不出酒、行令、婚戀 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { assert, TestSuite } from './TestRunner';
import { isMarkedLine, setActualAgeSource } from '../assets/scripts/core/systems/AdultGate';
import {
    gossipLineOf, NAMED_GOSSIP, PERSONALITY_GOSSIP, synthesizeSeasonChronicle, visibleSeasonChronicle, type SeasonChronicleState,
} from '../assets/scripts/core/systems/SeasonChronicle';
import { DEFAULT_IDLE_PROPOSALS, proposalLine, type IdleProposal } from '../assets/scripts/core/life/IdleProposals';
import { moonGuestBeat, normalizeStageLines, recruitIntroFor, type StageRenderEnv } from '../assets/scripts/core/fun/FunStageLines';
import { emptyFunState } from '../assets/scripts/core/fun/FunState';

const DRINK = NAMED_GOSSIP['zhang-fei'];
const GAME = PERSONALITY_GOSSIP.Playful[1];
const AGES: Array<[string, number | undefined]> = [['17', 17], ['缺', undefined]];
const named = (id: string, age: number | undefined) => ({ id, name: id, age, personality: { type: 'Playful' as const } });
const draws = (fn: (r: () => number) => string): Set<string> => new Set([0, 0.49, 0.5, 0.99].map((v) => fn(() => v)));

export function createMinorAgeGateTextSuite(): TestSuite {
    const suite = new TestSuite('MinorAgeGateText（18 歲以下不出酒、行令、婚戀句）');

    suite.test('軼事：17 歲與年齡缺抽得到別句、不抽行令與專屬酒婚句；18 歲照舊', () => {
        for (const [label, age] of AGES) {
            const playful = draws((r) => gossipLineOf(named('p', age), r));
            assert.equals(PERSONALITY_GOSSIP.Playful[0].replace('{Name}', 'p'), [...playful].join(), label);
            for (const id of ['zhang-fei', 'mi-furen']) {
                for (const line of draws((r) => gossipLineOf(named(id, age), r))) assert.isFalse(isMarkedLine(line), `${label} ${line}`);
            }
        }
        assert.equals(2, draws((r) => gossipLineOf(named('p', 18), r)).size);
        assert.equals(DRINK, gossipLineOf(named('zhang-fei', 18), () => 0));
        assert.equals(NAMED_GOSSIP['mi-furen'], gossipLineOf(named('mi-furen', 18), () => 0));
        assert.equals(NAMED_GOSSIP['zhuge-liang'], gossipLineOf(named('zhuge-liang', 17), () => 0), '沒被標記的專屬軼事照出');
    });

    suite.test('合成：15～17 歲仍上季報，只是沒有被標記的句子', () => {
        const state = synthesizeSeasonChronicle({ season: 1, nations: [], generals: [named('zhang-fei', 15), named('p', 17)] }, () => 0.99, false);
        assert.equals(2, state.gossip.length);
        assert.isFalse(state.gossip.some(isMarkedLine), state.gossip.join());
    });

    suite.test('舊存檔的句子：只在顯示端濾，主角滿 18 才看得到，原物件不動', () => {
        const old: SeasonChronicleState = { season: 1, trend: 't', gossip: [DRINK, GAME.replace('{Name}', '阿樂'), '舊軼事'], encounterId: null, encounterChoice: null, read: true };
        const view = (age: number | undefined) => visibleSeasonChronicle(old, false, [{ id: 'zhang-fei', name: '張飛', age }, { id: 'x', name: '阿樂', age }]).gossip;
        for (const [label, age] of AGES) assert.equals('舊軼事', view(age).join(), label);
        assert.equals(3, view(18).length);
        assert.equals('舊軼事', visibleSeasonChronicle(old, false, []).gossip.join(), '認不出主角不顯示');
        assert.equals(3, old.gossip.length);
    });

    suite.test('舉手提案：任一方未滿 18 就不邀酒', () => {
        const visit: IdleProposal = { generalId: 'a', type: 'visit', partnerId: 'b', lineIdx: 0 } as IdleProposal;
        const line = (a?: number, b?: number): string => {
            setActualAgeSource((id) => (id === 'a' ? a : b));
            try { return proposalLine(DEFAULT_IDLE_PROPOSALS, visit, 'Brave', { general: 'a', partner: 'b' } as never); }
            finally { setActualAgeSource(null); }
        };
        assert.isTrue(isMarkedLine(line(18, 18)));
        for (const [a, b] of [[17, 18], [18, 17], [undefined, 18], [18, undefined]]) {
            const text = line(a, b);
            assert.isTrue(text.length > 0 && !isMarkedLine(text), `${a}/${b} ${text}`);
        }
    });

    suite.test('招募自介與滿月酒賀詞（16 歲起出場）：未滿 18 不講酒話', () => {
        const root = process.cwd();
        const read = (rel: string) => JSON.parse(readFileSync(join(root, 'assets/resources', rel), 'utf8'));
        const zh = read('i18n/zh-TW.json') as Record<string, string>;
        const lines = normalizeStageLines(read('data/fun-stage-lines.json'))!;
        const env: StageRenderEnv = { translate: (key) => zh[key] ?? key, honor: '主公' };
        const beat = (age: number | undefined) => {
            setActualAgeSource(() => age);
            try {
                const g = { id: 'zhang-fei', name: '張飛', gender: '男', age };
                const moon = moonGuestBeat(lines, g, { id: 'c', name: '阿寶' }, env);
                const intro = recruitIntroFor(lines, g, emptyFunState(), env);
                return [moon?.toastText, moon?.osText, moon?.giftName, intro?.introText, intro?.osText].map((x) => x ?? '');
            } finally { setActualAgeSource(null); }
        };
        assert.isTrue(beat(18).some(isMarkedLine));
        for (const [label, age] of AGES) {
            const out = beat(age);
            assert.equals('', out.filter(isMarkedLine).join(), label);
            assert.isTrue(out[3].length > 0, `${label} 仍有自介`);
        }
    });

    return suite;
}
