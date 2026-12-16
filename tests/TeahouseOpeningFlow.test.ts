/**
 * TeahouseOpeningFlow.test.ts — 新手茶館開場節拍資料與驗證器 headless 測試（doc_spec_0031 §19）
 *
 * 鎖住：正式資料通過驗證；節拍順序為六拍；開場信引用現有 copy.letter.opening.* key；
 * 缺 key、斷鏈、孤兒、循環、順序錯都會被擋下；待決題留在 todo 不算錯誤。
 *
 * Unity 對照：像一支 Editor 驗證腳本，資料改壞時在編輯期就報錯。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import {
    TeahouseBeat,
    TeahouseOpeningFlow,
    validateTeahouseOpeningFlow,
} from '../assets/scripts/core/systems/newbie/TeahouseOpeningFlow';

const ROOT = path.resolve(__dirname, '..');

function readJson(rel: string): unknown {
    return JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));
}

function loadFlow(): TeahouseOpeningFlow {
    return readJson('assets/resources/data/newbie/teahouse-opening.json') as TeahouseOpeningFlow;
}

function loadKeys(): Set<string> {
    return new Set(Object.keys(readJson('assets/resources/i18n/zh-TW.json') as Record<string, unknown>));
}

function cloneFlow(): TeahouseOpeningFlow {
    return JSON.parse(JSON.stringify(loadFlow())) as TeahouseOpeningFlow;
}

export function createTeahouseOpeningFlowSuite(): TestSuite {
    const suite = new TestSuite('TeahouseOpeningFlow (新手茶館開場節拍 doc_spec_0031 §19)');

    suite.test('正式節拍資料通過驗證', () => {
        const result = validateTeahouseOpeningFlow(loadFlow(), loadKeys());
        assert.equals(0, result.errors.length, result.errors.join(' | '));
        assert.isTrue(result.ok);
    });

    suite.test('節拍依序為六拍：信、阿米、首抽、泡茶、選地區、市集季節', () => {
        const result = validateTeahouseOpeningFlow(loadFlow(), loadKeys());
        assert.equals(
            ['tea_01_wake_letter', 'tea_02_ami_enter', 'tea_03_destiny_first_pull',
             'tea_04_tea_lesson', 'tea_05_pick_region_origin', 'tea_06_reveal_market_season'].join(','),
            result.orderedBeatIds.join(','),
        );
    });

    suite.test('開場信引用現有 copy.letter.opening.* key，且 key 皆存在於 zh-TW', () => {
        const flow = loadFlow();
        const keys = loadKeys();
        const letter = flow.beats[0];
        assert.equals(
            ['copy.letter.opening.title', 'copy.letter.opening.body', 'copy.letter.opening.button'].join(','),
            letter.textKeys.join(','),
        );
        for (const key of letter.textKeys) assert.isTrue(keys.has(key));
    });

    suite.test('待決題留在 todo，含 Q-NEW-6 NPC 與 Q-NEW-7 第二故事', () => {
        const flow = loadFlow();
        const all = [...flow.todo, ...(flow.npcs?.todo ?? []), ...flow.beats.flatMap((b) => b.todo)].join('\n');
        assert.isTrue(all.includes('Q-NEW-6'));
        assert.isTrue(all.includes('Q-NEW-7'));
        const result = validateTeahouseOpeningFlow(flow, loadKeys());
        assert.isTrue(result.todos.length > 0);
        assert.isTrue(result.ok);
    });

    suite.test('引用不存在的 key 會失敗', () => {
        const flow = cloneFlow();
        flow.beats[0].textKeys.push('TEAHOUSE.not.exist');
        const result = validateTeahouseOpeningFlow(flow, loadKeys());
        assert.isFalse(result.ok);
        assert.isTrue(result.errors.some((e) => e.includes('TEAHOUSE.not.exist')));
    });

    suite.test('next 指向不存在的節拍（斷鏈）會失敗', () => {
        const flow = cloneFlow();
        flow.beats[1].next = 'tea_99_missing';
        const result = validateTeahouseOpeningFlow(flow, loadKeys());
        assert.isFalse(result.ok);
        assert.isTrue(result.errors.some((e) => e.includes('tea_99_missing')));
    });

    suite.test('中段拍的 next 被改為 null（鏈斷、末拍不明）會失敗', () => {
        const flow = cloneFlow();
        flow.beats[2].next = null;
        const result = validateTeahouseOpeningFlow(flow, loadKeys());
        assert.isFalse(result.ok);
        assert.isTrue(result.errors.some((e) => e.includes('孤兒') || e.includes('斷在')));
    });

    suite.test('循環與孤兒節拍會失敗', () => {
        const flow = cloneFlow();
        flow.beats[5].next = 'tea_01_wake_letter';
        const result = validateTeahouseOpeningFlow(flow, loadKeys());
        assert.isFalse(result.ok);
        assert.isTrue(result.errors.some((e) => e.includes('循環') || e.includes('被多個')));
    });

    suite.test('trigger.afterBeat 與實際前一拍不符會失敗', () => {
        const flow = cloneFlow();
        flow.beats[3].trigger = { type: 'afterBeat', beat: 'tea_01_wake_letter' };
        const result = validateTeahouseOpeningFlow(flow, loadKeys());
        assert.isFalse(result.ok);
        assert.isTrue(result.errors.some((e) => e.includes('afterBeat')));
    });

    suite.test('節拍 id 重複會失敗', () => {
        const flow = cloneFlow();
        const dup: TeahouseBeat = { ...flow.beats[1] };
        flow.beats.push(dup);
        const result = validateTeahouseOpeningFlow(flow, loadKeys());
        assert.isFalse(result.ok);
        assert.isTrue(result.errors.some((e) => e.includes('重複')));
    });

    suite.test('非物件與空節拍直接失敗，不拋例外', () => {
        assert.isFalse(validateTeahouseOpeningFlow(null, loadKeys()).ok);
        assert.isFalse(validateTeahouseOpeningFlow({ beats: [] }, loadKeys()).ok);
    });

    return suite;
}
