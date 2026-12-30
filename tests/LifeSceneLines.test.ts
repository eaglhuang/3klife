/**
 * LifeSceneLines.test.ts — 生活技能影響場景台詞（PROG-2-10451）
 * 驗收：技能專屬台詞優先、等級門檻、性格語氣、通用台詞性別過濾、資料一致性（場景／技能／i18n key）。
 */
import { TestSuite, assert } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';
import {
    DEFAULT_GENERIC_SCENE_LINES as GENERIC, DEFAULT_SKILL_SCENE_LINES as CFG, pickSceneLine, toneOfPersonality, validateSkillSceneLines,
} from '../assets/scripts/core/life/LifeSceneLines';
import type { SkillSceneLinesConfig } from '../assets/scripts/core/life/LifeSceneLines';
import { DEFAULT_LIFE_SKILLS } from '../assets/scripts/core/life/LifeSkills';

const I18N = path.join(__dirname, '..', 'assets', 'resources', 'i18n');
const CATALOG_SKILLS = (JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'assets', 'resources', 'data', 'life-skill-catalog.json'), 'utf8')) as { skills: { id: string; scenes?: string[] }[] }).skills;
const fixed = (v: number) => () => v;
const LIFE_MAP_SCENES = new Set(((JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'assets', 'resources', 'data', 'life-area-maps.json'), 'utf8')) as { areas: { scenes: { id: string }[] }[] }).areas).flatMap(a => a.scenes.map(sc => sc.id)));

export function createLifeSceneLinesSuite(): TestSuite {
    const suite = new TestSuite('LifeSceneLines (PROG-2-10451)');

    suite.test('技能等級達門檻且場景相符 → 出該技能專屬台詞，skillId 回傳', () => {
        const p = pickSceneLine(CFG, GENERIC, { sceneId: 'mkt_smithy', personality: 'Brave', skillLevels: { smithing: CFG.minSkillLevel } }, fixed(0));
        assert.isTrue(p !== null, '應命中');
        assert.equals('smithing', p!.skillId!, 'skillId');
        assert.contains(p!.key, 'life.skill_line.smithing.', 'key 前綴');
    });

    suite.test('技能等級低於門檻 → 退回通用場景台詞', () => {
        const p = pickSceneLine(CFG, GENERIC, { sceneId: 'mkt_smithy', personality: 'Brave', skillLevels: { smithing: CFG.minSkillLevel - 1 } }, fixed(0));
        assert.isTrue(p !== null, '應有通用台詞');
        assert.equals(null, p!.skillId, '應為通用');
        assert.isFalse(p!.key.startsWith('life.skill_line.'), '不應是技能台詞');
    });

    suite.test('同場景多技能 → 取等級最高者', () => {
        const scene = 'edu_chess';
        const skills = DEFAULT_LIFE_SKILLS.skills.filter(s => s.scenes.includes(scene)).map(s => s.id);
        assert.isTrue(skills.length >= 1, '資料需有場景對應技能');
        const levels: Record<string, number> = {};
        skills.forEach((id, i) => { levels[id] = CFG.minSkillLevel + i; });
        const best = skills.filter(id => CFG.skillLines[id]?.scene === scene);
        const p = pickSceneLine(CFG, GENERIC, { sceneId: scene, personality: 'Wise', skillLevels: levels }, fixed(0));
        if (best.length > 0) assert.equals(best[best.length - 1], p!.skillId!, '取等級最高');
    });

    suite.test('性格 → 語氣標籤，且專屬台詞優先同 tone 版本', () => {
        assert.equals('steady', toneOfPersonality(CFG, 'Loyal'), 'Loyal');
        assert.equals('playful', toneOfPersonality(CFG, 'Playful'), 'Playful');
        const p = pickSceneLine(CFG, GENERIC, { sceneId: 'mkt_tavern', personality: 'Playful', skillLevels: { cooking_brew: 5 } }, fixed(0));
        assert.equals('playful', p!.tone, 'tone 回傳性格標籤');
        assert.equals('life.skill_line.cooking_brew.2', p!.key, 'Playful 應取 playful 版本');
    });

    suite.test('無同 tone 版本時退回該技能全部台詞', () => {
        const cfg: SkillSceneLinesConfig = {
            ...CFG,
            skillLines: { smithing: { scene: 'mkt_smithy', lines: [{ key: 'life.skill_line.smithing.1', tone: 'bold' }] } },
        };
        const p = pickSceneLine(cfg, GENERIC, { sceneId: 'mkt_smithy', personality: 'Wise', skillLevels: { smithing: 4 } }, fixed(0));
        assert.equals('life.skill_line.smithing.1', p!.key, '唯一台詞');
    });

    suite.test('通用台詞依性別過濾；無 gender 時只取 any', () => {
        const generic = { schema: 'x', scenes: { t: { lines: [{ key: 'k.m', gender: 'male' as const }, { key: 'k.f', gender: 'female' as const }] } } };
        const cfg: SkillSceneLinesConfig = { ...CFG, skillLines: {} };
        assert.equals('k.m', pickSceneLine(cfg, generic, { sceneId: 't', personality: 'Brave', skillLevels: {}, gender: 'male' }, fixed(0))!.key, '男');
        assert.equals(null, pickSceneLine(cfg, generic, { sceneId: 't', personality: 'Brave', skillLevels: {} }, fixed(0)), '無 gender 無 any');
        assert.equals(null, pickSceneLine(cfg, generic, { sceneId: 'none', personality: 'Brave', skillLevels: {} }, fixed(0)), '無場景');
    });

    suite.test('同 seed 同結果（rng 注入）', () => {
        const a = pickSceneLine(CFG, GENERIC, { sceneId: 'gov_hall', personality: 'Loyal', skillLevels: {} }, fixed(0.99));
        const b = pickSceneLine(CFG, GENERIC, { sceneId: 'gov_hall', personality: 'Loyal', skillLevels: {} }, fixed(0.99));
        assert.equals(a!.key, b!.key, '決定性');
    });

    suite.test('validateSkillSceneLines fail-fast：非法 tone 與 key 格式丟錯', () => {
        assert.throws(() => validateSkillSceneLines({ ...CFG, skillLines: { x: { scene: 's', lines: [{ key: 'life.skill_line.x.1', tone: 'angry' as never }] } } }));
        assert.throws(() => validateSkillSceneLines({ ...CFG, skillLines: { x: { scene: 's', lines: [{ key: 'bad.key', tone: 'bold' }] } } }));
    });

    suite.test('資料一致：技能存在且場景屬於該技能、（通用台詞表不強制）', () => {
        for (const [skillId, entry] of Object.entries(CFG.skillLines)) {
            const def = DEFAULT_LIFE_SKILLS.skills.find(s => s.id === skillId);
            const catDef = CATALOG_SKILLS.find(s => s.id === skillId);
            assert.isTrue(!!def || !!catDef, `技能 ${skillId} 需存在於 life-skills-config 或 life-skill-catalog`);
            const scenes = def ? def.scenes : (catDef!.scenes ?? []);
            // provisional：尚無對應場景的 catalog 技能（不會被 pickSceneLine 命中）；
            // PROG-2-10470：已改對應 life-area-maps 既有場景者，場景必須是已登記的場景（catalog 場景清單另行擴充）
            assert.isTrue(entry.scene === 'provisional' || scenes.includes(entry.scene) || LIFE_MAP_SCENES.has(entry.scene), `${skillId} 場景 ${entry.scene} 需為該技能場景、已登記場景或 provisional`);
        }
    });

    suite.test('資料一致：技能台詞 key 在四語系 i18n 皆存在', () => {
        const keys = Object.values(CFG.skillLines).flatMap(e => e.lines.map(l => l.key));
        for (const locale of ['zh-TW', 'zh-CN', 'en', 'ja']) {
            const dict = JSON.parse(fs.readFileSync(path.join(I18N, `${locale}.json`), 'utf8')) as Record<string, string>;
            for (const k of keys) assert.isTrue(typeof dict[k] === 'string' && dict[k].length > 0, `${locale} 缺 ${k}`);
        }
    });

    suite.test('PROG-2-10470：原 provisional 九條技能已對應 life-area-maps 既有場景，且等級達門檻時出台詞', () => {
        const maps = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'assets', 'resources', 'data', 'life-area-maps.json'), 'utf8')) as { areas: { scenes: { id: string }[] }[] };
        const sceneIds = new Set(maps.areas.flatMap((a) => a.scenes.map((sc) => sc.id)));
        const expected: Record<string, string> = {
            weaving: 'mkt_tailor', carpentry: 'mkt_carpenter', horse_care: 'out_ranch', farming: 'out_farm', divination: 'edu_daoist',
            archery: 'mil_range', spear_drill: 'mil_barracks', storytelling: 'mkt_story', snacks: 'mkt_street',
        };
        for (const [skillId, sceneId] of Object.entries(expected)) {
            const entry = CFG.skillLines[skillId];
            assert.isTrue(entry.scene === sceneId, `${skillId} 應對應 ${sceneId}，實際 ${entry.scene}`);
            assert.isTrue(sceneIds.has(sceneId), `${sceneId} 不在 life-area-maps`);
            assert.isTrue(!('plannedScene' in entry), `${skillId} 不應保留 plannedScene`);
            const p = pickSceneLine(CFG, GENERIC, { sceneId, personality: 'Loyal', skillLevels: { [skillId]: CFG.minSkillLevel }, gender: 'male' }, fixed(0));
            assert.isTrue(p !== null && p.skillId === skillId, `${skillId} 在 ${sceneId} 應出專屬台詞`);
        }
        const none = Object.values(CFG.skillLines).filter((e) => e.scene === 'provisional');
        assert.isTrue(none.length === 0, '不應再有 provisional 場景');
    });

    suite.test('玉雕／造紙練習台詞：場景存在、每技能至少一句、四語系鍵齊全且非空、不含「AI」「系統」', () => {
        const maps = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'assets', 'resources', 'data', 'life-area-maps.json'), 'utf8')) as { areas: { scenes: { id: string }[] }[] };
        const sceneIds = new Set(maps.areas.flatMap((a) => a.scenes.map((sc) => sc.id)));
        for (const skillId of ['jade_carving', 'paper_making']) {
            const entry = CFG.skillLines[skillId];
            assert.isTrue(!!entry, `${skillId} 缺台詞`);
            assert.isTrue(sceneIds.has(entry.scene), `${skillId} 場景 ${entry.scene} 不在 life-area-maps`);
            assert.isTrue(entry.lines.length >= 1, `${skillId} 至少一句`);
            for (const locale of ['zh-TW', 'zh-CN', 'en', 'ja']) {
                const dict = JSON.parse(fs.readFileSync(path.join(I18N, `${locale}.json`), 'utf8')) as Record<string, string>;
                for (const l of entry.lines) {
                    const text = dict[l.key];
                    assert.isTrue(typeof text === 'string' && text.trim().length > 0, `${locale} 缺或空 ${l.key}`);
                    if (locale === 'zh-TW') assert.isTrue(!/AI|系統/.test(text), `${l.key} 玩家可見文字不得含「AI」「系統」`);
                }
            }
        }
    });

    return suite;
}
