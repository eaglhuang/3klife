/**
 * 招賢館每個元件的位置與文字（不載入 Cocos）。畫面分層樣板：版面或資料層改動後和基準逐畫面比對。
 *   列出：npx ts-node --transpile-only --project tsconfig.test.json tests/coreux/recruitDump.ts（加 --all 列全部螢幕）
 *   更新基準：同上加 --write；基準每種狀態一行（畫面數、元件數、清單雜湊），哪裡不同用列出的清單前後比對
 */
import { createHash } from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import type { GeneralConfig } from '../../assets/scripts/core/models/GeneralUnit';
import { installOfficerFeatureUnlocks, resetOfficerFeatureUnlocks } from '../../assets/scripts/core/systems/OfficerFeatureUnlocks';
import { RecruitFlow, type RecruitFlowHost } from '../../assets/scripts/ui/coreux/RecruitFlow';
import { UX_TEST_SIZES, type UxTestSize } from './uxScreenCheck';

const ROOT = path.join(__dirname, '..', '..');
const read = (rel: string) => JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));
export const RECRUIT_DUMP_FILE = path.join(__dirname, 'recruit-layout.golden.txt');

function pool(): GeneralConfig[] {
    const ids = (read('assets/resources/data/gacha-config.json') as { poolId: string; candidateIds: string[] }[]).find((p) => p.poolId === 'hero-pool')!.candidateIds;
    const all = read('assets/resources/data/generals.json') as GeneralConfig[];
    return ids.map((id) => all.find((g) => g.id === id)!);
}

interface State { name: string; gold?: number; tier?: number; exp?: number; wait?: number; empty?: boolean; area?: boolean; long?: boolean; acts?: string[] }
const STATES: readonly State[] = [
    { name: '未開放-0', tier: 1, exp: 0 }, { name: '未開放-40', tier: 1, exp: 40 }, { name: '未開放-100', tier: 1, exp: 100 },
    { name: '已在名冊', gold: 3200 }, { name: '可招募', gold: 3200, acts: ['pick:4'] }, { name: '黃金不夠', gold: 1000, acts: ['pick:4'] },
    { name: '剛招到', gold: 3200, acts: ['pick:4', 'hire'] }, { name: '第4頁', gold: 3200, acts: ['page:1', 'page:1', 'page:1'] },
    { name: '有傳聞', gold: 3200, area: true, acts: ['pick:3'] }, { name: '尋訪冷卻', gold: 3200, wait: 7.9 * 3600000 },
    { name: '尋訪結果', gold: 3200, acts: ['visit'] }, { name: '空名單', gold: 0, empty: true },
    { name: '長字', gold: 3200, long: true, area: true, acts: ['pick:3'] }, { name: '長字尋訪', gold: 3200, long: true, acts: ['visit'] },
    { name: '長字未開放', tier: 1, long: true },
];

async function flowOf(s: State): Promise<RecruitFlow> {
    let gold = s.gold ?? 0;
    let wait = s.wait ?? 0;
    const owned = new Set(['liu-bei', 'zhao-yun']);
    const LONG = '公孫瓚麾下白馬義從大都督兼領幽州諸軍事';
    const all = s.empty ? [] : s.long ? pool().map((g) => ({ ...g, name: LONG })) : pool();
    const host: RecruitFlowHost = {
        candidates: () => all, ownedIds: () => owned, gold: () => gold,
        spendGold: (n) => { if (gold < n) return false; gold -= n; return true; },
        recruit: async (g) => { owned.add(g.id); },
        officer: () => ({ tier: s.tier ?? 2, exp: s.exp ?? 100 }), visitWaitMs: () => wait,
        visit: async () => { wait = 8 * 3600000; return { outcome: 'commoner', name: s.long ? LONG.repeat(8) : '王氏', quality: 'R' }; },
        lookup: s.long ? (k) => (k === 'ui.recruit.locked.note' ? LONG.repeat(12) : k) : undefined,
        openGeneral: () => undefined, openOfficer: () => undefined,
        areaOf: s.area ? () => '洛陽' : undefined,
    };
    const flow = new RecruitFlow(host);
    for (const a of s.acts ?? []) await flow.act(a);
    return flow;
}

const num = (v: unknown): unknown => (typeof v === 'number' ? Math.round(v * 100) / 100 : v);
/** 一個元件一行，鍵名排序；數字取到小數兩位 */
const line = (o: object): string => JSON.stringify(o, (_k, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b))) : num(v)));

export async function recruitDump(sizes: readonly UxTestSize[] = UX_TEST_SIZES): Promise<string> {
    const out: string[] = [];
    // 路人傳聞會抽句子，固定亂數才能比對
    const random = Math.random;
    Math.random = () => 0;
    installOfficerFeatureUnlocks(read('assets/resources/data/officer-feature-unlocks.json'));
    try {
        for (const state of STATES) {
            for (const size of sizes) {
                const screen = (await flowOf(state)).draw(size.w, size.h, size.insets);
                out.push(`## ${state.name} ${size.w}x${size.h}${size.insets ? ' 瀏海' : ''} ${screen.frame.portrait ? '直式' : '橫式'} ${line(screen.frame)}`);
                for (const item of screen.items) out.push(line(item));
            }
        }
    } finally {
        Math.random = random;
        resetOfficerFeatureUnlocks();
    }
    return out.join('\n') + '\n';
}

/** 清單濃縮成一種狀態一行：狀態、畫面數、元件數、雜湊（涵蓋全部螢幕） */
export function recruitDigest(dump: string): string {
    const states = new Map<string, string[]>();
    for (const block of dump.split(/^(?=## )/m).filter(Boolean)) {
        const name = block.split(' ')[1];
        states.set(name, [...(states.get(name) ?? []), block]);
    }
    return [...states].map(([name, blocks]) => {
        const items = blocks.reduce((n, b) => n + b.trimEnd().split('\n').length - 1, 0);
        return `${name}｜${blocks.length} 畫面｜${items} 元件｜${createHash('sha1').update(blocks.join('')).digest('hex').slice(0, 12)}`;
    }).join('\n') + '\n';
}

if (require.main === module) {
    const sizes = process.argv.includes('--all') || process.argv.includes('--write') ? UX_TEST_SIZES : [UX_TEST_SIZES[7], UX_TEST_SIZES[9]];
    void recruitDump(sizes).then((text) => {
        if (process.argv.includes('--write')) fs.writeFileSync(RECRUIT_DUMP_FILE, recruitDigest(text));
        else process.stdout.write(text);
    });
}
