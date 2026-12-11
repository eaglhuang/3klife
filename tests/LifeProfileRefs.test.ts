/**
 * LifeProfileRefs.test.ts — 武將生活檔案（life-profile.json／life-skills-profile.json）的 id 參照檢查
 * 每位武將的 homeScene、affinityScene、props 場景必須存在於 life-scenes.json；
 * 生活技能必須存在於 life-skill-catalog.json 或 life-skills-config.json。
 * 道具 id（item_*）目前沒有道具表，本批已不寫入；送禮喜好標籤（tag_*）無表，僅檢查格式。
 */
import { TestSuite, assert } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';

const DATA = path.join(__dirname, '..', 'assets', 'resources', 'data');
const readJson = (f: string) => JSON.parse(fs.readFileSync(path.join(DATA, f), 'utf8'));

export function createLifeProfileRefsSuite(): TestSuite {
    const suite = new TestSuite('LifeProfileRefs (武將生活檔案 id 參照)');
    // 場景 id 以 life-scenes.json 為主；life-area-maps.json 的場景索引另外列入（目前含 gov_strategy，但 life-scenes.json 未列）。
    const areaMaps = readJson('life-area-maps.json') as { areas: { scenes: { id: string }[] }[] };
    const sceneIds = new Set<string>([
        ...(readJson('life-scenes.json').scenes as { id: string }[]).map((s) => s.id),
        ...areaMaps.areas.flatMap((a) => a.scenes.map((s) => s.id)),
    ]);
    const catalog = readJson('life-skill-catalog.json');
    const config = readJson('life-skills-config.json');
    const skillIds = new Set<string>([
        ...(catalog.skills as { id: string }[]).map((s) => s.id),
        ...(config.skills as { id: string }[]).map((s) => s.id),
    ]);
    const profiles = readJson('life-profile.json').generals as Record<string, {
        homeScene: string;
        affinityScene: Record<string, number>;
        props: Record<string, string>;
        likes: string[];
        dislikes: string[];
    }>;
    const skillProfiles = readJson('life-skills-profile.json').generals as Record<string, {
        skills: Record<string, number>;
        hobby: string[];
    }>;

    suite.test('每位 life-profile 的 homeScene、affinityScene、props 場景都存在於場景表', () => {
        for (const [key, p] of Object.entries(profiles)) {
            assert.isTrue(sceneIds.has(p.homeScene), `${key} homeScene 不存在：${p.homeScene}`);
            for (const scene of Object.keys(p.affinityScene)) {
                assert.isTrue(sceneIds.has(scene), `${key} affinityScene 場景不存在：${scene}`);
            }
            for (const scene of Object.keys(p.props)) {
                assert.isTrue(sceneIds.has(scene), `${key} props 場景不存在：${scene}`);
            }
        }
    });

    suite.test('每位 life-profile 的喜好與厭惡標籤格式為 tag_ 開頭（尚無標籤表，僅檢查格式）', () => {
        for (const [key, p] of Object.entries(profiles)) {
            for (const tag of [...p.likes, ...p.dislikes]) {
                assert.isTrue(/^tag_[a-z_]+$/.test(tag), `${key} 標籤格式錯誤：${tag}`);
            }
        }
    });

    suite.test('每位 life-skills-profile 的技能與愛好都存在於技能目錄，愛好必為已列技能', () => {
        for (const [gid, s] of Object.entries(skillProfiles)) {
            for (const skill of Object.keys(s.skills)) {
                assert.isTrue(skillIds.has(skill), `${gid} 技能不存在：${skill}`);
            }
            for (const h of s.hobby) {
                assert.isTrue(h in s.skills, `${gid} 愛好未列在技能內：${h}`);
            }
        }
    });

    return suite;
}
