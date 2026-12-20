import { strict as assert } from 'node:assert';
import { HOWTO_KEYS, HOWTO_STORAGE_KEY, howToLines, isHowToSeen, markHowToSeen, shouldAutoShowHowTo } from '../assets/scripts/ui/life/LifeHowTo';

function mem(init: Record<string, string> = {}) {
    const m = new Map(Object.entries(init));
    return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); }, m };
}

(() => {
    const st = mem();
    assert.equal(shouldAutoShowHowTo(st, 'smithing'), true);
    assert.equal(markHowToSeen(st, 'smithing'), true);
    assert.equal(shouldAutoShowHowTo(st, 'smithing'), false);
    assert.equal(shouldAutoShowHowTo(st, 'cooking'), true, '別的玩法仍會彈');
    assert.equal(markHowToSeen(st, 'smithing'), false, '重複標記不寫入');
    markHowToSeen(st, 'cooking');
    assert.deepEqual(JSON.parse(st.m.get(HOWTO_STORAGE_KEY)!), ['cooking', 'smithing']);
    // 壞值當全新
    for (const bad of ['{', '"x"', '{"a":1}', 'null']) assert.equal(isHowToSeen(mem({ [HOWTO_STORAGE_KEY]: bad }), 'a'), false);
    assert.equal(JSON.stringify([...JSON.parse('["a",3,"",null]').filter((x: unknown) => typeof x === 'string' && x)]), '["a"]');
    assert.equal(isHowToSeen(mem({ [HOWTO_STORAGE_KEY]: '["a",3,null]' }), 'a'), true);
    // storage 不可用：永遠彈、不記錄
    assert.equal(shouldAutoShowHowTo(null, 'x'), true);
    assert.equal(markHowToSeen(null, 'x'), false);
    // 四行；缺目標略過；標題取 i18n key（中文退回字在 cocos 層，不在此測）
    const tr = (k: string) => k;
    assert.equal(howToLines('目標一句', tr).length, 4);
    assert.equal(howToLines('  ', tr).length, 3);
    assert.equal(howToLines('', tr)[0], HOWTO_KEYS.title);
    console.log('LifeHowTo OK');
})();
