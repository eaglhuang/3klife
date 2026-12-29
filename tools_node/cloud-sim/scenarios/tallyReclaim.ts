/**
 * 情境：tallyReclaim（退役武將身上的虎符收回倉庫）。
 * A 退役收回／關著仍持有；B 關著退役存檔、開著讀檔收回、再存讀不重複提示；
 * C 持符者不是退役武將，開關皆不收回；D 收回後可再派給別的武將。
 * 每個檢查不過就記下，最後 process.exit(1)；全過 exit 0。開關用完 setV66Switch(name, null) 還原。
 */
import { setV66Switch } from '../../../assets/scripts/core/systems/V66Switches';
import { GameSession, InMemoryRosterStore } from '../../../assets/scripts/core/managers/GameSession';
import { LegacyService } from '../../../assets/scripts/core/services/LegacyService';
import { PlayerSaveService } from '../../../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../../../assets/scripts/core/storage/MemoryStorageAdapter';
import type { GeneralConfig } from '../../../assets/scripts/core/models/GeneralUnit';

const failures: string[] = [];
function check(ok: boolean, msg: string): void {
    if (!ok) { failures.push(msg); console.log(`  [不通過] ${msg}`); }
}

/** 同 tests/RetireDeathTallyChain.test.ts 的 general() */
function gen(id: string, age: number, extra: Record<string, unknown> = {}): GeneralConfig {
    return {
        id, name: id, faction: 'shu', gender: '男', age, hp: 1000,
        vitality: 100, maxVitality: 100,
        str: 80, int: 60, lea: 70, pol: 50, cha: 60, luk: 40,
        ...extra,
    } as unknown as GeneralConfig;
}

/** 同 tests/RetireDeathTallyChain.test.ts 的 createSession() */
function createSession(adapter: MemoryStorageAdapter, roster: GeneralConfig[]): GameSession {
    const session = new GameSession();
    session.setRosterStore(new InMemoryRosterStore(roster));
    session.setSaveService(new PlayerSaveService(adapter));
    session.setLifecycle(new LegacyService(adapter));
    session.startNewGame(20261014);
    session.setRandomSource(() => 0.99);
    return session;
}

const card = (uid: string) => ({ uid, templateId: uid, quality: 'R', stars: 1, troopType: 'cavalry', source: 'reward', sourceGeneralUid: 'x' }) as never;

/** 起始資料：vet 是要退役的老將；zhao 是現役武將。虎符 t1 掛在 holder 身上 */
async function setup(holder: string): Promise<{ adapter: MemoryStorageAdapter; s: GameSession }> {
    const adapter = new MemoryStorageAdapter();
    const s = createSession(adapter, [gen('vet', 70, { isHistorical: true, maxLifespan: 90 }), gen('zhao', 30)]);
    await s.registerTallyCards([card('t1')]);
    const r = await s.equipTally('t1', holder);
    check(r !== null && r.ok === true, `前提：t1 應能裝到 ${holder}`);
    return { adapter, s };
}

function loyaltyOf(s: GameSession, id: string): string {
    const g = (s.roster as unknown as GeneralConfig[]).find((x) => x.id === id);
    return JSON.stringify((g as unknown as { loyaltyState?: unknown })?.loyaltyState ?? null);
}

function reclaimLines(lines: string[]): string[] {
    return lines.filter((l) => l.includes('虎符'));
}

/** A：持符傳承卡武將退役。開＝收回＋一句提示、忠誠不變；關＝仍持有 */
async function scenarioA(): Promise<void> {
    console.log('情境 A（vet 持符退役）');
    const out: string[] = [];
    for (const on of [true, false]) {
        setV66Switch('tallyReclaim', on);
        try {
            const { s } = await setup('vet');
            const loyaltyBefore = loyaltyOf(s, 'vet');
            await s.retireGeneral('vet');
            const notices = reclaimLines(s.consumeTallyNotices());
            const held = s.tallyOf('vet');
            const label = on ? '開' : '關';
            if (on) {
                check(held === null, 'A 開：vet 身上虎符應收回');
                check(s.tallyHoldings['t1'] === null, 'A 開：t1 應回倉庫（無人持有）');
                check(notices.length === 1, `A 開：應有一句虎符提示，實際 ${notices.length} 句`);
                check(loyaltyOf(s, 'vet') === loyaltyBefore, 'A 開：vet 忠誠應不變');
            } else {
                check(held === 't1', 'A 關：vet 應仍持有 t1');
                check(notices.length === 0, `A 關：不應有虎符提示，實際 ${notices.length} 句`);
            }
            out.push(`${label}：vet持符=${held ?? '無'}，提示=${notices.length}句，忠誠不變=${loyaltyOf(s, 'vet') === loyaltyBefore}`);
        } finally { setV66Switch('tallyReclaim', null); }
    }
    console.log(`  開→${out[0]} ／ 關→${out[1]}`);
}

/** B：關著退役後存檔；開著讀檔收回；再存讀一次不重複提示、資料一致 */
async function scenarioB(): Promise<void> {
    console.log('情境 B（關著退役存檔，開著讀檔）');
    setV66Switch('tallyReclaim', false);
    let adapter: MemoryStorageAdapter;
    try {
        const made = await setup('vet');
        adapter = made.adapter;
        await made.s.retireGeneral('vet');
        check(made.s.tallyOf('vet') === 't1', 'B 關：退役後 vet 應仍持符');
        await made.s.save();
    } finally { setV66Switch('tallyReclaim', null); }

    setV66Switch('tallyReclaim', true);
    try {
        const b = createSession(adapter!, []);
        check(await b.load(), 'B：開著讀檔應成功');
        check(b.tallyOf('vet') === null, 'B 開讀檔：vet 應被收回');
        const firstNotices = b.takeTallyReclaimNotices();
        check(firstNotices.length === 1, `B 開讀檔：應有一句提示，實際 ${firstNotices.length} 句`);
        await b.save();

        const c = createSession(adapter!, []);
        check(await c.load(), 'B：第二次讀檔應成功');
        const secondNotices = c.takeTallyReclaimNotices();
        check(secondNotices.length === 0, `B 再讀：不應重複提示，實際 ${secondNotices.length} 句`);
        const consistent = JSON.stringify(c.tallyHoldings) === JSON.stringify(b.tallyHoldings) && c.tallyOf('vet') === null;
        check(consistent, 'B 再讀：虎符資料應與收回後一致');
        console.log(`  讀檔提示=${firstNotices.length}句；再讀提示=${secondNotices.length}句；資料一致=${consistent}`);
    } finally { setV66Switch('tallyReclaim', null); }
}

/** C：持符者是現役非退役武將（zhao），別人退役；開關皆不應收回 */
async function scenarioC(): Promise<void> {
    console.log('情境 C（zhao 持符，vet 退役，非退役持符者）');
    const out: string[] = [];
    for (const on of [true, false]) {
        setV66Switch('tallyReclaim', on);
        try {
            const { s } = await setup('zhao');
            await s.retireGeneral('vet');
            const notices = reclaimLines(s.consumeTallyNotices());
            check(s.tallyOf('zhao') === 't1', `C ${on ? '開' : '關'}：zhao 應仍持符`);
            check(notices.length === 0, `C ${on ? '開' : '關'}：不應有虎符提示`);
            out.push(`${on ? '開' : '關'}：zhao持符=${s.tallyOf('zhao') ?? '無'}，提示=${notices.length}句`);
        } finally { setV66Switch('tallyReclaim', null); }
    }
    console.log(`  ${out.join(' ／ ')}`);
}

/** D：收回後再派給 zhao，不丟例外 */
async function scenarioD(): Promise<void> {
    console.log('情境 D（收回後再派給 zhao）');
    setV66Switch('tallyReclaim', true);
    try {
        const { s } = await setup('vet');
        await s.retireGeneral('vet');
        let r: Awaited<ReturnType<GameSession['equipTally']>> | undefined;
        try {
            r = await s.equipTally('t1', 'zhao');
        } catch (e) {
            check(false, `D：再派虎符丟例外：${e instanceof Error ? e.message : String(e)}`);
        }
        check(r !== undefined && r !== null && r.ok === true, 'D：t1 應可再裝到 zhao');
        check(s.tallyOf('zhao') === 't1', 'D：zhao 應持有 t1');
        console.log(`  再派結果 ok=${String(r?.ok)}，zhao持符=${s.tallyOf('zhao') ?? '無'}`);
    } finally { setV66Switch('tallyReclaim', null); }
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
