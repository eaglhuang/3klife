/**
 * 第一年略過台詞：用真資料掃名單。略過只在第一年新流程存檔；每位受影響武將在該來源仍有句可說。
 */
import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import { assert, TestSuite } from './TestRunner';
import skipData from '../assets/resources/data/first-year-skip-lines.json';
import { setFirstYearLineSkipSource } from '../assets/scripts/core/systems/FirstYearLineSkip';
import { isLineBlockedFor, setActualAgeSource } from '../assets/scripts/core/systems/AdultGate';
import { RecruitLineService, type RecruitLineSituation } from '../assets/scripts/core/dialogue/RecruitLineService';
import { AffinityLineService, type AffinityLineKind, type AffinityStageTable } from '../assets/scripts/core/dialogue/AffinityLineService';
import { GIFT_LEVELS, GiftReactionService, type GiftTag } from '../assets/scripts/core/dialogue/GiftReactionService';
import { LIFE_SKILL_LINE_KINDS, LifeSkillLineService } from '../assets/scripts/core/dialogue/LifeSkillLineService';
import { seeGeneralFirstMet } from '../assets/scripts/core/dialogue/FirstMeetLobby';
import { lifeWeekSayText } from '../assets/scripts/core/life/LifeWeek';

const DATA = join(process.cwd(), 'assets/resources');
const read = <T = any>(path: string): T => {
    const file = join(DATA, `${path}.json`);
    return (existsSync(file) ? JSON.parse(readFileSync(file, 'utf-8')) : null) as T;
};
const loader = { load: async (path: string) => read(path), release: () => undefined };
const STAGES = read<{ stages: AffinityStageTable }>('data/affinity-line-stages').stages;
const SOURCES = skipData.sources as Record<string, Record<string, string[]>>;
const LOCALES = ['zh-TW', 'zh-CN', 'en', 'ja'];

/** 成年人＋第一年新流程（年齡閘不介入，只看略過名單） */
async function inFirstYear<T>(active: boolean, fn: () => Promise<T>): Promise<T> {
    setActualAgeSource(() => 30);
    setFirstYearLineSkipSource(() => active);
    try { return await fn(); } finally { setFirstYearLineSkipSource(null); setActualAgeSource(null); }
}

/** 某檔裡有被列入名單句子的武將 */
function affected(source: string, locale: string, file: Record<string, unknown>): string[] {
    const listed = new Set(SOURCES[source]?.[locale] ?? []);
    return Object.keys(file).filter((id) => JSON.stringify(file[id]).split('"').some((s) => listed.has(s)));
}

export function createFirstYearLineSkipSuite(): TestSuite {
    const suite = new TestSuite('FirstYearLineSkip');

    suite.test('名單每一句都在原檔裡（原句不刪）', () => {
        for (const source of Object.keys(SOURCES)) for (const locale of Object.keys(SOURCES[source])) {
            const at = source.startsWith('dialogue/life-skill-1217-full') ? source
                : source.startsWith('dialogue/gift') ? source.replace('gift/', `gift/${locale}/`)
                    : source.replace('/', `/${locale}/`);
            const raw = JSON.stringify(read(`data/${at}`));
            for (const line of SOURCES[source][locale]) assert.isTrue(raw.includes(JSON.stringify(line).slice(1, -1)), `${at}：${line}`);
        }
    });

    suite.test('只有第一年新流程存檔略過；沒掛或第二年照播', async () => {
        const line = SOURCES['recruit-lines/first_meet_protagonist']['zh-TW'][0];
        assert.isFalse(isLineBlockedFor('guo-jia', line));
        await inFirstYear(false, async () => assert.isFalse(isLineBlockedFor('guo-jia', line)));
        await inFirstYear(true, async () => assert.isTrue(isLineBlockedFor('guo-jia', line)));
    });

    suite.test('招募／初見／升星／告別：略過後有別句，或走通用退路', async () => {
        await inFirstYear(true, async () => {
            const silent: string[] = [];
            for (const locale of LOCALES) for (const kind of ['first_meet_protagonist', 'farewell_short', 'recruit_intro', 'star_up'] as RecruitLineSituation[]) {
                const s = new RecruitLineService({ loader, locale: () => locale, random: () => 0 });
                await s.ensure(kind);
                const source = `recruit-lines/${kind}`;
                for (const id of affected(source, locale, read(`data/recruit-lines/${locale}/${kind}`))) {
                    const pick = s.pick(id, kind);
                    if (!pick) silent.push(`${locale}:${kind}:${id}`);
                    else assert.isFalse(SOURCES[source][locale].includes(pick.text), pick.text);
                }
            }
            // 這幾位的初見句全在名單上（叫主角或當失憶旅人），走通用招呼
            assert.equals('ahui-nan,fei-shi,fu-shou,guan-xing,liu-yan,lu-ling-qi,luo-xian,ma-liang,peng-yang,xu-shu,xun-yu,yu-fan,zhang-bao-enemy,zhang-xian', Array.from(new Set(silent.map((x) => x.split(':')[2]))).sort().join(','));
            assert.isTrue(silent.every((x) => x.split(':')[1] === 'first_meet_protagonist'), silent.join());
        });
    });

    suite.test('初見沒有別句：顯示通用招呼，不出空白', async () => {
        await inFirstYear(true, async () => {
            const service = new RecruitLineService({ loader, locale: () => 'zh-TW' });
            const shown: string[] = [];
            seeGeneralFirstMet({
                session: { firstMeetGeneralIds: [], markGeneralFirstMet: async () => true },
                source: service as never, show: (t) => shown.push(t), fallback: () => '通用招呼', isAlive: () => true,
            }, 'fei-shi');
            for (let i = 0; i < 20 && shown.length === 0; i++) await new Promise((r) => setTimeout(r, 5));
            assert.equals('通用招呼', shown.join());
        });
    });

    suite.test('好感：每位受影響武將在同一交情段仍有句可說（同類或其他類）', async () => {
        await inFirstYear(true, async () => {
            for (const locale of LOCALES) {
                const s = new AffinityLineService({ loader, locale: () => locale, stages: STAGES, random: () => 0 });
                const kinds: AffinityLineKind[] = ['greet', 'request', 'thanks', 'mission_done', 'mission_fail'];
                for (const kind of kinds) await s.ensure(kind);
                for (const kind of kinds) {
                    const source = `affinity-lines/${kind}`;
                    for (const id of affected(source, locale, read(`data/affinity-lines/${locale}/${kind}`))) {
                        for (const stage of STAGES) {
                            const mine = [kind, 'greet' as const, 'thanks' as const].map((k) => s.pick(id, k, stage.minFriendship)?.text).filter(Boolean) as string[];
                            assert.isTrue(mine.length > 0, `${locale} ${kind} ${id} ${stage.minFriendship} 沒句子`);
                            for (const k of kinds) {
                                const text = s.pick(id, k, stage.minFriendship)?.text;
                                assert.isFalse(!!text && (SOURCES[`affinity-lines/${k}`]?.[locale] ?? []).includes(text), `${text}`);
                            }
                        }
                    }
                }
            }
        });
    });

    suite.test('送禮：每位受影響武將每一級仍有反應句', async () => {
        await inFirstYear(true, async () => {
            for (const locale of LOCALES) {
                const s = new GiftReactionService({ loader, locale: () => locale, random: () => 0 });
                for (const source of Object.keys(SOURCES).filter((k) => k.startsWith('dialogue/gift/'))) {
                    const tag = source.split('/')[2] as GiftTag;
                    await s.ensureTag(tag);
                    for (const id of affected(source, locale, read(`data/dialogue/gift/${locale}/${tag}`) ?? {})) {
                        for (const level of GIFT_LEVELS) {
                            const text = s.pick(id, tag, level)?.text;
                            assert.isTrue(!!text, `${locale} ${tag} ${id} ${level} 沒句子`);
                            assert.isFalse((SOURCES[source][locale] ?? []).includes(text!), text!);
                        }
                    }
                }
            }
        });
    });

    suite.test('生活技能（顏氏加句）：略過後各段仍有句', async () => {
        await inFirstYear(true, async () => {
            const s = new LifeSkillLineService({ loader, locale: () => 'zh-TW', generic: read('data/life-skill-lines-generic'), random: () => 0 });
            for (const source of Object.keys(SOURCES).filter((k) => k.startsWith('dialogue/life-skill-1217-full/'))) {
                const skill = source.split('/')[2];
                await s.enter(skill);
                for (const kind of LIFE_SKILL_LINE_KINDS) {
                    const text = s.lineFor('yan-shi', skill, kind);
                    assert.isTrue(!!text && !SOURCES[source]['zh-TW'].includes(text), `${skill} ${kind} ${text}`);
                }
                s.leave(skill);
            }
        });
    });

    suite.test('週行程：六少年引用到的台詞不受略過影響（整則不會消失）', async () => {
        await inFirstYear(true, async () => {
            const ids = read<{ youthIds: string[] }>('data/first-year-flow').youthIds;
            for (const name of ['opening_roommates_01', 'opening_roommates_02']) {
                const says: any[] = [];
                JSON.stringify(read(`data/life-weeks/${name}`), (k, v) => { if (k === 'says') says.push(...v); return v; });
                for (const say of says.filter((x) => x.lib !== 'skill')) for (const id of ids) {
                    const file = read(`data/affinity-lines/zh-TW/${say.lib}`);
                    assert.isTrue(lifeWeekSayText(file, id, say) !== '', `${name} ${id} ${say.lib}`);
                }
            }
        });
    });

    return suite;
}
