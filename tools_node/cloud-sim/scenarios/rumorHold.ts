/**
 * 情境：rumorHold（假消息撲空）。A/B/C 大地圖關；D 大地圖開，走 GameSession。
 * 每個檢查不過就記下，最後 process.exit(1)；全過 exit 0。開關用完 setV66Switch(name, null) 還原。
 */
import { setV66Switch } from '../../../assets/scripts/core/systems/V66Switches';
import { GameSession, GAME_SESSION_EVENTS, type RivalSeasonEventsPayload } from '../../../assets/scripts/core/managers/GameSession';
import { createRivalWorld } from '../../../assets/scripts/core/systems/RivalNations';
import { validatePlayerSaveSnapshot } from '../../../assets/scripts/core/services/PlayerSaveService';
import { setWorldTableOnForTest } from '../../../assets/scripts/core/world/CityStartOwners';

const failures: string[] = [];
function check(ok: boolean, msg: string): void {
    if (!ok) { failures.push(msg); console.log(`  [不通過] ${msg}`); }
}

/** 同 tests/IntelLoop.test.ts 的 hostile() */
async function hostile(believed?: boolean): Promise<GameSession> {
    const session = new GameSession();
    session.setAutoSave(false);
    const world = createRivalWorld();
    await session.setRivals({ nations: world.nations.map((n) => (n.id === 'wei' ? { ...n, atWar: true, relation: -100, troops: 50000, resources: { food: 99999, gold: 99999, fame: 50, intel: 100 } } : n)) });
    session.setRandomSource(() => 0);
    if (believed !== undefined) session.falseIntel.set('wei', { ok: true, nationId: 'wei', season: session.nextSeasonIndex, believed });
    return session;
}

/** 同 tests/IntelLoop.test.ts 的 season()：換季並回傳這一季來犯的勢力 */
async function season(session: GameSession): Promise<string[]> {
    setWorldTableOnForTest(false);
    const raiders: string[] = [];
    session.setEventEmitter({ emit: (name: string, payload: unknown) => {
        if (name === GAME_SESSION_EVENTS.RivalSeasonEvents) raiders.push(...(payload as RivalSeasonEventsPayload).events.map((e) => e.nationId));
    } });
    try { await session.advanceSeason(); } finally { setWorldTableOnForTest(null); }
    return raiders;
}

/** 同 tests/IntelLoop.test.ts 的 pinSili() */
function pinSili(session: GameSession): void {
    Object.assign(session as unknown as { _playerSeatId: string; _npcPlayerId: string }, { _playerSeatId: 'sili', _npcPlayerId: 'npc-intel-a' });
}

/** A：大地圖關，信了 → 開時 wei 撲空、關時 wei 來 */
async function scenarioA(): Promise<void> {
    console.log('情境 A（大地圖關，信了）');
    setV66Switch('rumorHold', true);
    let on = '';
    try {
        const s = await hostile(true);
        const raiders = await season(s);
        const outcomes = s.consumeRumorOutcomes();
        const foiled = outcomes.some((o) => o.nationId === 'wei' && o.foiled.includes('attack'));
        on = `wei在來犯=${raiders.includes('wei')}，rumor outcome有foiled=${foiled}`;
        check(!raiders.includes('wei'), 'A 開：wei 不應在來犯事件裡');
        check(foiled, 'A 開：rumor outcome 應有 foiled（attack）');
    } finally { setV66Switch('rumorHold', null); }
    setV66Switch('rumorHold', false);
    let off = '';
    try {
        const s = await hostile(true);
        const raiders = await season(s);
        off = `wei在來犯=${raiders.includes('wei')}`;
        check(raiders.includes('wei'), 'A 關：wei 應在來犯事件裡');
    } finally { setV66Switch('rumorHold', null); }
    console.log(`  開=${on} ／ 關=${off}`);
}

/** B：沒信（識破）→ 開關結果相同，wei 都來 */
async function scenarioB(): Promise<void> {
    console.log('情境 B（大地圖關，識破）');
    const run = async (on: boolean): Promise<string> => {
        setV66Switch('rumorHold', on);
        try {
            const s = await hostile(false);
            const raiders = await season(s);
            check(raiders.includes('wei'), `B ${on ? '開' : '關'}：wei 應來犯`);
            return `wei在來犯=${raiders.includes('wei')}`;
        } finally { setV66Switch('rumorHold', null); }
    };
    const on = await run(true);
    const off = await run(false);
    console.log(`  開=${on} ／ 關=${off}`);
}

/** C：信了 → 存讀 → 換季；開著 rumorHold 時下一季假消息已失效，wei 可再來 */
async function scenarioC(): Promise<void> {
    console.log('情境 C（大地圖關，信了後存讀，再換季）');
    setV66Switch('rumorHold', true);
    try {
        const s = await hostile(true);
        const first = await season(s);
        check(!first.includes('wei'), 'C：第一季 wei 應撲空');
        const again = new GameSession();
        again.setAutoSave(false);
        await again.applySnapshot(validatePlayerSaveSnapshot(JSON.parse(JSON.stringify(s.createSnapshot(new Date(0))))));
        again.setRandomSource(() => 0);
        const carried = again.rumorAftermathOf('wei');
        check(carried === true, `C：存讀後 rumorAftermathOf(wei) 應為 true，實際 ${String(carried)}`);
        const second = await season(again);
        check(second.includes('wei'), 'C：存讀後換季，wei 應可再來');
        console.log(`  開=第一季wei在來犯=${first.includes('wei')}，存讀後aftermath=${String(carried)}，下一季wei在來犯=${second.includes('wei')}`);
    } finally { setV66Switch('rumorHold', null); }
}

/** D：大地圖開，走 GameSession：換季到 previewLordRaiders 非空，取一家 X，存檔後兩個新 session 分開／關 rumorHold 比較 */
async function scenarioD(): Promise<void> {
    console.log('情境 D（大地圖開，諸侯宣戰，走 GameSession）');
    setWorldTableOnForTest(true);
    try {
        const session = new GameSession();
        session.setAutoSave(false);
        await session.setRivals(createRivalWorld());
        pinSili(session);
        session.setRandomSource(() => 0.5);
        let X = '';
        for (let n = 0; n < 100 && !X; n++) {
            const [first] = Array.from(session.previewLordRaiders());
            if (first) X = first;
            else await session.advanceSeason();
        }
        check(!!X, 'D 前提：100 季內有諸侯預演會向玩家宣戰');
        if (!X) { console.log('  開=(未找到) ／ 關=(未找到)'); return; }
        const snap = JSON.parse(JSON.stringify(session.createSnapshot(new Date(0))));
        const run = async (on: boolean): Promise<boolean> => {
            setV66Switch('rumorHold', on);
            try {
                const s = new GameSession();
                s.setAutoSave(false);
                await s.applySnapshot(validatePlayerSaveSnapshot(JSON.parse(JSON.stringify(snap))));
                s.setRandomSource(() => 0.5);
                s.falseIntel.set(X, { ok: true, nationId: X, season: s.nextSeasonIndex, believed: true });
                await s.advanceSeason();
                return s.peekLordWorldEvents().some((e) => e.kind === 'warDeclared' && e.lordId === X && e.targetLordId === 'player');
            } finally { setV66Switch('rumorHold', null); }
        };
        const onDeclared = await run(true);
        const offDeclared = await run(false);
        check(!onDeclared, `D 開：${X} 本季不應對玩家宣戰`);
        check(offDeclared, `D 關：${X} 本季應對玩家宣戰`);
        console.log(`  X=${X}；開=${X}對玩家宣戰=${onDeclared} ／ 關=${X}對玩家宣戰=${offDeclared}`);
    } finally {
        setWorldTableOnForTest(null);
    }
}

async function main(): Promise<void> {
    await scenarioA();
    await scenarioB();
    await scenarioC();
    await scenarioD();
    if (failures.length) {
        console.log(`結果：${failures.length} 個檢查不通過`);
        process.exit(1);
    }
    console.log('結果：全部通過');
    process.exit(0);
}

main().catch((e) => {
    console.log(`例外：${e instanceof Error ? e.stack : String(e)}`);
    process.exit(1);
});
