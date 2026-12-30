import { TestSuite, assert } from './TestRunner';
import type { AidNationInput, AidGeneralCooldowns, AllyAidTuning } from '../assets/scripts/core/systems/AllyAidDecision';
import { loadAllyAidFlowTuning } from '../assets/scripts/core/systems/diplomacy/AllyAidFlow';
import {
    allyAidReasonTextKey,
    buildAllyAidRequestRows,
    sendAllyAidRequest,
    type AllyAidRequestAlly,
    type AllyAidRequestContext,
} from '../assets/scripts/core/systems/diplomacy/AllyAidRequestPanel';
import aidTuningJson from '../assets/resources/data/world-stage/ally-aid-tuning.json';
import zhTW from '../assets/resources/i18n/parts/ALLYAID.zh-TW.json';
import zhCN from '../assets/resources/i18n/parts/ALLYAID.zh-CN.json';
import en from '../assets/resources/i18n/parts/ALLYAID.en.json';
import ja from '../assets/resources/i18n/parts/ALLYAID.ja.json';

const AID_TUNING = aidTuningJson as unknown as AllyAidTuning;
const FLOW_TUNING = loadAllyAidFlowTuning();
const SEASON = 10;

function nation(id: string, overrides: Partial<AidNationInput> = {}): AidNationInput {
    return {
        nationId: id,
        relation: 70,
        relationToEnemy: 0,
        personality: { aggression: 50, honor: 60, caution: 40 },
        troops: 8000,
        busyAtWar: false,
        recentLoss: false,
        pestersThisSeason: 0,
        officers: [
            { generalId: `${id}_a`, power: 80, blocked: false },
            { generalId: `${id}_b`, power: 60, blocked: false },
        ],
        ...overrides,
    };
}

function ctx(cooldowns: AidGeneralCooldowns = {}): AllyAidRequestContext {
    return { season: SEASON, cooldowns, aidTuning: AID_TUNING, flowTuning: FLOW_TUNING };
}

function ally(id: string, overrides: Partial<AidNationInput> = {}): AllyAidRequestAlly {
    return { nationId: id, name: `name-${id}`, nation: nation(id, overrides) };
}

const KEYS = [
    'worldstage.allyaid.panel.send',
    'worldstage.allyaid.panel.empty',
    'worldstage.allyaid.panel.hint',
    'worldstage.allyaid.panel.selected',
    'worldstage.allyaid.panel.chance',
    'worldstage.allyaid.panel.status.ready',
    'worldstage.allyaid.panel.status.cooling',
    'worldstage.allyaid.panel.result.accepted',
    'worldstage.allyaid.panel.result.none',
    'worldstage.allyaid.panel.reason.busy_at_war',
    'worldstage.allyaid.panel.reason.resting',
    'worldstage.allyaid.panel.reason.no_general',
    'worldstage.allyaid.panel.reason.low_trust',
    'worldstage.allyaid.panel.reason.troops_thin',
    'worldstage.allyaid.panel.reason.just_not_now',
];

export function createAllyAidRequestPanelSuite(): TestSuite {
    const suite = new TestSuite('AllyAidRequestPanel');

    suite.test('可求援的盟友顯示機率（0～100 整數）且狀態為 ready', () => {
        const [row] = buildAllyAidRequestRows([ally('wu')], ctx());
        assert.equals('ready', row.status);
        assert.isTrue(row.chancePct !== null && row.chancePct >= 0 && row.chancePct <= 100);
        assert.isTrue(Number.isInteger(row.chancePct));
        assert.isTrue(row.blockKey === undefined);
    });

    suite.test('邦交為負的盟友不可用，原因為 low_trust，沒有機率', () => {
        const [row] = buildAllyAidRequestRows([ally('wu', { relation: -5 })], ctx());
        assert.equals('unavailable', row.status);
        assert.equals('low_trust', row.blockKey);
        assert.isTrue(row.chancePct === null);
    });

    suite.test('兵力不足的盟友不可用，原因為 troops_thin', () => {
        const [row] = buildAllyAidRequestRows([ally('wu', { troops: 100 })], ctx());
        assert.equals('troops_thin', row.blockKey);
        assert.equals('unavailable', row.status);
    });

    suite.test('盟友自己正在打仗（facts）時仍可求援（12/11 裁決：忙碌不擋），機率低於平時', () => {
        const [calm] = buildAllyAidRequestRows([ally('wu')], ctx());
        const [busy] = buildAllyAidRequestRows([{ ...ally('wu'), facts: { atWarFlag: true } }], ctx());
        assert.equals('ready', busy.status);
        assert.isTrue(busy.chancePct !== null && calm.chancePct !== null && busy.chancePct < calm.chancePct);
    });

    suite.test('名冊全部在一年冷卻內：狀態 cooling，顯示還要幾季（一年＝四季）', () => {
        const cooldowns: AidGeneralCooldowns = {
            wu_a: { nationId: 'wu', lastAidSeason: SEASON - 1, count: 1 },
            wu_b: { nationId: 'wu', lastAidSeason: SEASON - 2, count: 1 },
        };
        const [row] = buildAllyAidRequestRows([ally('wu')], ctx(cooldowns));
        assert.equals('cooling', row.status);
        assert.equals('resting', row.blockKey);
        // 最早解除者：wu_b 上次派在 season-2，還要 4-2=2 季
        assert.equals(2, row.seasonsLeft);
        assert.isTrue(row.chancePct === null);
    });

    suite.test('冷卻只擋派過的武將：另一位仍可派，盟友維持 ready', () => {
        const cooldowns: AidGeneralCooldowns = {
            wu_a: { nationId: 'wu', lastAidSeason: SEASON, count: 1 },
        };
        const [row] = buildAllyAidRequestRows([ally('wu')], ctx(cooldowns));
        assert.equals('ready', row.status);
    });

    suite.test('送出求援：只回傳結算，不改冷卻；先答應者為 winner，其餘為 superseded 或 refused', () => {
        const allies = [ally('wu'), ally('shu'), ally('wei')];
        const outcome = sendAllyAidRequest({ battleId: 'battle-1', allies, ctx: ctx() });
        assert.equals(3, outcome.invites.length);
        const accepted = outcome.invites.filter((i) => i.state === 'accepted');
        assert.isTrue(accepted.length <= 1);
        if (accepted.length === 1) {
            assert.equals(accepted[0].nationId, outcome.winner?.nationId);
            assert.isTrue(outcome.invites.every((i) => i.state === 'accepted' || i.state === 'superseded' || i.state === 'refused'));
        } else {
            assert.isTrue(outcome.winner === null);
        }
    });

    suite.test('送出求援結果可重現：同一 battleId 與資料，結算相同', () => {
        const allies = [ally('wu'), ally('shu')];
        const a = sendAllyAidRequest({ battleId: 'battle-x', allies, ctx: ctx() });
        const b = sendAllyAidRequest({ battleId: 'battle-x', allies, ctx: ctx() });
        assert.equals(JSON.stringify(a.invites), JSON.stringify(b.invites));
    });

    suite.test('每個理由代碼都對應到四語系的文案鍵', () => {
        const reasons = ['busy_at_war', 'resting', 'no_general', 'low_trust', 'troops_thin', 'just_not_now'] as const;
        for (const r of reasons) {
            assert.equals(`worldstage.allyaid.panel.reason.${r}`, allyAidReasonTextKey(r));
        }
    });

    suite.test('面板文案四語系齊全，且不出現「AI」或「系統」', () => {
        const locales = [zhTW, zhCN, en, ja] as Record<string, string>[];
        for (const key of KEYS) {
            for (const loc of locales) {
                const text = loc[key];
                assert.isTrue(typeof text === 'string' && text.length > 0, `缺少 ${key}`);
                assert.isFalse(/AI|系統/.test(text), `文案含禁用字：${key}`);
            }
        }
    });

    return suite;
}
