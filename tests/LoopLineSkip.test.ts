/**
 * 「每天同一時辰」略過台詞：用真資料。第一年、第三年、舊存檔都略過；受影響的 NPC 各有別句。
 */
import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import { assert, TestSuite } from './TestRunner';
import skipData from '../assets/resources/data/loop-skip-lines.json';
import { setFirstYearLineSkipSource } from '../assets/scripts/core/systems/FirstYearLineSkip';
import { isLineBlockedFor, isNpcLineBlocked, setActualAgeSource, setHouseholdAdultSource, teaLineFor } from '../assets/scripts/core/systems/AdultGate';
import { LobbyLineService } from '../assets/scripts/core/dialogue/LobbyLineService';
import { PasserbyLineService, type PasserbyLineFile, type PasserbyLineKind, type PasserbyMood } from '../assets/scripts/core/dialogue/PasserbyLineService';

const read = <T = any>(path: string): T => {
    const file = join(process.cwd(), 'assets/resources', `${path}.json`);
    return (existsSync(file) ? JSON.parse(readFileSync(file, 'utf-8')) : null) as T;
};
const SOURCES = skipData.sources as Record<string, Record<string, string[]>>;
const LOCALES = ['zh-TW', 'zh-CN', 'en', 'ja'];
const ALL = ([] as string[]).concat(...Object.keys(SOURCES).map((s) => ([] as string[]).concat(...LOCALES.map((l) => SOURCES[s][l]))));
/** 第一年新流程、第三年、舊存檔（沒掛判定） */
const SAVES: [string, (() => boolean) | null][] = [['第一年', () => true], ['第三年', () => false], ['舊存檔', null]];

async function inEverySave(fn: (save: string) => Promise<void>): Promise<void> {
    setActualAgeSource(() => 30);
    setHouseholdAdultSource(() => true);
    try {
        for (const [save, source] of SAVES) { setFirstYearLineSkipSource(source); await fn(save); }
    } finally {
        setFirstYearLineSkipSource(null); setActualAgeSource(null); setHouseholdAdultSource(null);
    }
}

export function createLoopLineSkipSuite(): TestSuite {
    const suite = new TestSuite('LoopLineSkip');

    suite.test('名單四句四語都在原檔裡（原句不刪）', () => {
        assert.equals(16, ALL.length);
        for (const source of Object.keys(SOURCES)) for (const locale of LOCALES) {
            const path = `data/${source.replace(/\/([^/]+)$/, `/${locale}/$1`)}`;
            const raw = JSON.stringify(read(path));
            for (const line of SOURCES[source][locale]) assert.isTrue(raw.includes(JSON.stringify(line).slice(1, -1)), `${path}：${line}`);
        }
    });

    suite.test('第一年、第三年、舊存檔：兩個台詞出口都擋', async () => {
        await inEverySave(async (save) => {
            for (const line of ALL) {
                assert.isTrue(isLineBlockedFor('yang-yi', line), `${save} ${line}`);
                assert.isTrue(isNpcLineBlocked(line), `${save} ${line}`);
                assert.equals(null, teaLineFor(line));
            }
        });
    });

    suite.test('路人（客棧掌櫃、說書人、城門守衛）：每一組都還有別句', async () => {
        await inEverySave(async (save) => {
            for (const source of Object.keys(SOURCES).filter((s) => s.startsWith('dialogue/npc-pool/'))) {
                const occupation = source.split('/')[2];
                // zh-TW 平常讀 npc-pool-1217；也測缺那份時退回 npc-pool
                for (const locale of LOCALES) for (const skip1217 of [false, true]) {
                    let roll = 0;
                    const service = new PasserbyLineService({
                        loader: { load: async (p: string) => (skip1217 && p.includes('npc-pool-1217') ? null : read(p)), release: () => undefined },
                        locale: () => locale, random: () => roll, recentLimit: 0, blocked: isNpcLineBlocked, substitute: teaLineFor,
                    });
                    service.open();
                    const data = read<PasserbyLineFile>(`data/dialogue/npc-pool/${locale}/${occupation}`);
                    const personalities = Object.keys(data).sort();
                    for (let seed = 0; seed < personalities.length; seed++) {
                        for (const mood of Object.keys(data[personalities[seed]]) as PasserbyMood[]) {
                            for (const kind of ['greet', 'idle', 'farewell'] as PasserbyLineKind[]) {
                                for (let i = 0; i < 12; i++) {
                                    roll = i / 12;
                                    const text = await service.line({ id: `p${i}`, occupation, seed }, kind, mood);
                                    // npc-pool 本來就缺的組（不是略過造成的）不算
                                    if (text === null && !data[personalities[seed]][mood]?.[kind]?.length) continue;
                                    assert.isTrue(!!text && !ALL.includes(text), `${save} ${locale} ${occupation} ${mood} ${kind}：${text}`);
                                }
                            }
                        }
                    }
                    service.close();
                }
            }
        });
    });

    suite.test('大廳閒聊（楊儀）：四語都還有別句', async () => {
        await inEverySave(async (save) => {
            for (const locale of LOCALES) {
                let roll = 0;
                const service = new LobbyLineService({ loader: { load: async (p: string) => read(p), release: () => undefined }, locale: () => locale, random: () => roll });
                await service.ensure('idle');
                const seen = new Set<string>();
                for (let i = 0; i < 20; i++) {
                    roll = i / 20;
                    const text = service.pick('yang-yi', 'idle')?.text ?? '';
                    assert.isTrue(!!text && !ALL.includes(text), `${save} ${locale}：${text}`);
                    seen.add(text);
                }
                assert.equals(9, seen.size);
            }
        });
    });

    return suite;
}
