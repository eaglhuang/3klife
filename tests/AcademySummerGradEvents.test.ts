/**
 * AcademySummerGradEvents.test.ts — 學府夏訓（夏季）與結業事件資料完整性（PROG-2-12607 資料層）
 *
 * 1. 夏訓 5 則、結業 5 則；id 不重複；夏訓事件標 season: 1（夏季）
 * 2. 每則剛好兩個選項 A／B，效果欄位合法：statDelta 只用五維 key，值為 1～5 整數；moodDelta 為 -6～15 整數（驟雨避涼 B 為 +15，約一檔）
 * 3. 文案 key 格式正確，且每個 key 都在 i18n-requests/PROG-2-12607.json 有 zhTW 非空的請求（文字交翻譯管理員）
 * 4. 請求中的 key 不得已存在於 zh-TW 語系檔（避免覆蓋既有文字）
 */
import { assert, TestSuite } from './TestRunner';
import summerGrad from '../assets/resources/data/academy-summer-grad-events.json';
import zhTWLocale from '../assets/resources/i18n/zh-TW.json';
import requestFile from '../i18n-requests/PROG-2-12607.json';
import { ACADEMY_SUMMER_GRAD_CONFIG, ACADEMY_SUMMER_EVENTS, ACADEMY_GRADUATION_EVENTS, summerEventsForSeason } from '../assets/scripts/core/systems/nurture/AcademySummerGradEvents';
import { AcademyId, ACADEMY_STAT_KEYS, AcademyStateSnapshot, AcademyActionPayload, AcademyStatKey } from '../assets/scripts/core/systems/nurture/AcademyTypes';
import { createAcademySnapshot, resolveAcademyAction } from '../assets/scripts/core/systems/nurture/AcademyTrainingEngine';

const ADMISSION = {
    worldSeed: 'world-alpha', clanUuid: 'clan-001', childId: 'child-zhao', academyId: AcademyId.YINGCHUAN,
    admissionTurn: 48, initialStats: { str: 30, lea: 40, int: 50, pol: 45, cha: 35 },
};

function nextAction(state: AcademyStateSnapshot): AcademyActionPayload {
    if (state.pendingInterrupt) return { actionType: 'RESOLVE_INTERRUPT', selectedOptionId: state.interruptOptions[0] };
    if (state.energy < 25) return { actionType: 'REST' };
    const target: AcademyStatKey = ACADEMY_STAT_KEYS[state.currentTurn % ACADEMY_STAT_KEYS.length];
    return { actionType: 'TRAIN', targetStat: target };
}

/** 跑完整局，回傳每次 SEASON_EVENT 打斷點出現的 (季序, 事件 id) 與結業事件 id；flag 由呼叫端設定 */
function playThrough(childId = 'child-zhao'): { events: string[]; gradId: string | null; final: AcademyStateSnapshot; flow: string[] } {
    let state = createAcademySnapshot({ ...ADMISSION, childId });
    const events: string[] = [];
    const flow: string[] = [];
    let gradId: string | null = null;
    for (let guard = 0; guard < 400 && !state.graduated; guard++) {
        if (state.pendingInterrupt === 'SEASON_EVENT' && state.seasonEventPending) {
            events.push(state.seasonEventPending);
            if (ACADEMY_GRADUATION_EVENTS.some((e) => e.id === state.seasonEventPending)) gradId = state.seasonEventPending;
        }
        if (state.pendingInterrupt) flow.push(state.pendingInterrupt);
        state = resolveAcademyAction(state, nextAction(state));
    }
    return { events, gradId, final: state, flow };
}

type RawOption = {
    id: string;
    labelKey: string;
    statDelta: Record<string, number>;
    moodDelta: number;
};

type RawEvent = {
    id: string;
    season?: number;
    titleKey: string;
    lineKey: string;
    options: RawOption[];
};

type RequestRow = { key: string; zhTW: string; screen: string; maxWidth: number; note: string };

const SUMMER = summerGrad.summer as unknown as readonly RawEvent[];
const GRADUATION = summerGrad.graduation as unknown as readonly RawEvent[];
const ALL: readonly RawEvent[] = [...SUMMER, ...GRADUATION];
const STAT_KEYS = ['str', 'lea', 'int', 'pol', 'cha'];
const KEY_PATTERN = /^[A-Za-z][A-Za-z0-9_]*(\.[A-Za-z0-9_]+)+$/;
const REQUESTS = new Map<string, RequestRow>(
    (requestFile.requests as unknown as RequestRow[]).map((r) => [r.key, r]),
);
const LOCALE = zhTWLocale as unknown as Record<string, string>;

function eventKeys(e: RawEvent): string[] {
    return [e.titleKey, e.lineKey, ...e.options.map((o) => o.labelKey)];
}

export function createAcademySummerGradEventsSuite(): TestSuite {
    const suite = new TestSuite('AcademySummerGradEvents (學府夏訓／結業事件資料完整性)');

    suite.test('1. 夏訓 5 則（夏季 season=1）、結業 5 則，id 不重複', () => {
        assert.equals(5, SUMMER.length, '夏訓事件應為 5 則');
        assert.equals(5, GRADUATION.length, '結業事件應為 5 則');
        for (const e of SUMMER) assert.equals(1, e.season, `${e.id} 應標夏季 season=1`);
        const ids = ALL.map((e) => e.id);
        assert.equals(ids.length, new Set(ids).size, '事件 id 不可重複');
    });

    suite.test('2. 每則剛好兩個選項 A／B，效果欄位合法', () => {
        for (const e of ALL) {
            assert.equals(2, e.options.length, `${e.id} 應有兩個選項`);
            assert.equals('A', e.options[0].id, `${e.id} 第一選項 id 應為 A`);
            assert.equals('B', e.options[1].id, `${e.id} 第二選項 id 應為 B`);
            for (const o of e.options) {
                assert.isTrue(Number.isInteger(o.moodDelta), `${e.id}.${o.id} moodDelta 非整數`);
                assert.inRange(o.moodDelta, -6, 15, `${e.id}.${o.id} moodDelta 超出 -6～15`);
                for (const [stat, v] of Object.entries(o.statDelta)) {
                    assert.isTrue(STAT_KEYS.includes(stat), `${e.id}.${o.id} statDelta 含未知維度 ${stat}`);
                    assert.isTrue(Number.isInteger(v) && v >= 1 && v <= 5, `${e.id}.${o.id} statDelta.${stat} 須為 1～5 整數`);
                }
            }
        }
    });

    suite.test('3. 文案 key 格式正確，且在 PROG-2-12607 請求檔有 zhTW 非空的請求', () => {
        const missing: string[] = [];
        for (const e of ALL) {
            for (const key of eventKeys(e)) {
                assert.isTrue(KEY_PATTERN.test(key), `${key} 格式不合法`);
                const row = REQUESTS.get(key);
                if (!row || row.zhTW.trim().length === 0) missing.push(key);
            }
        }
        assert.equals(0, missing.length, `請求檔缺少或空白的文案 key：${missing.join(', ')}`);
    });

    suite.test('4. 請求的 key 若已存在於 zh-TW 語系檔，文字必須與請求 zhTW 相同（翻譯管理員已入庫）', () => {
        const clashes = [...REQUESTS.entries()]
            .filter(([k, row]) => Object.prototype.hasOwnProperty.call(LOCALE, k) && LOCALE[k] !== row.zhTW)
            .map(([k]) => k);
        assert.equals(0, clashes.length, `以下 key 已存在於 zh-TW 且文字不同：${clashes.join(', ')}`);
    });

    suite.test('5. flag 預設 false：不抽夏訓、不抽結業，流程不插入結業事件', () => {
        assert.equals(false, ACADEMY_SUMMER_GRAD_CONFIG.enabled, 'flag 預設必須為 false');
        assert.equals(0, summerEventsForSeason(1).length, 'flag 關閉時夏季不併池');
        const r = playThrough();
        assert.equals(true, r.final.graduated, '應能畢業');
        assert.equals(0, r.events.filter((id) => id.startsWith('SE_SUMMER_') || id.startsWith('GRAD_')).length, 'flag 關閉不得出現夏訓／結業事件');
    });

    suite.test('6. 季節過濾：只有夏季（season 1）併入夏訓事件，其餘季節為空', () => {
        ACADEMY_SUMMER_GRAD_CONFIG.enabled = true;
        try {
            assert.equals(5, summerEventsForSeason(1).length);
            for (const s of [0, 2, 3]) assert.equals(0, summerEventsForSeason(s).length, `season ${s} 不得有夏訓事件`);
            // 全局跑完，夏訓事件只會出現在夏季抽事件的回合（第 14 回合起、季序 1）；事件池順延也僅限夏季事件被抽到時
            const ids = new Set(ACADEMY_SUMMER_EVENTS.map((e) => e.id));
            let hitSummer = 0;
            for (let i = 0; i < 40; i++) {
                const r = playThrough(`child-${i}`);
                hitSummer += r.events.filter((id) => ids.has(id)).length;
                assert.equals(true, r.events.filter((id) => ids.has(id)).length <= 1, '同局夏訓事件最多一則（夏季只抽一次）');
            }
            assert.equals(true, hitSummer > 0, '40 局內夏季應至少抽到一次夏訓事件');
        } finally { ACADEMY_SUMMER_GRAD_CONFIG.enabled = false; }
    });

    suite.test('7. 結業事件被抽、先於畢業，且同種子決定性一致', () => {
        ACADEMY_SUMMER_GRAD_CONFIG.enabled = true;
        try {
            const a = playThrough();
            const b = playThrough();
            assert.equals(true, a.gradId !== null, '開 flag 後結業前必抽一則結業事件');
            assert.equals(a.gradId, b.gradId, '同種子結業事件應相同');
            assert.equals(JSON.stringify(a.events), JSON.stringify(b.events), '同種子事件序列應相同');
            assert.equals(true, a.final.graduated, '事件結算後仍會畢業');
            const n = a.flow.length;
            assert.equals('GRADUATION', a.flow[n - 1], '最後一個打斷點為結業確認');
            assert.equals('SEASON_EVENT', a.flow[n - 2], '結業確認前一個為結業事件');
            const seen = new Set<string>();
            for (let i = 0; i < 40; i++) { const g = playThrough(`child-${i}`).gradId; if (g) seen.add(g); }
            assert.equals(true, seen.size >= 2, '不同種子應抽到不同結業事件');
        } finally { ACADEMY_SUMMER_GRAD_CONFIG.enabled = false; }
    });

    suite.test('8. 驟雨避涼 B 為心情 +15（約一檔）', () => {
        const e = ACADEMY_SUMMER_EVENTS.find((x) => x.id === 'SE_SUMMER_RAIN_SHELTER');
        assert.equals(15, e?.options.find((o) => o.id === 'B')?.moodDelta);
    });

    return suite;
}
