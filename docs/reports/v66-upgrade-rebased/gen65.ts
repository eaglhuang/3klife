/* eslint-disable */
// fe7aeec738：用十年自動玩 driver（tests/TenYearPlayDriver.ts 插兩個掛點後的臨時副本 zzDrv.ts）從新開局玩出真舊檔
import { readFileSync, writeFileSync } from 'fs';
import { join } from 'path';
const OUT = process.env.GEN_OUT!; const NOPAY = process.env.NOPAY === '1';
const { MemoryStorageAdapter } = require('../assets/scripts/core/storage/MemoryStorageAdapter');
const store = new Map<string, any>(); const mirror = new Map<string, string>();
const P = MemoryStorageAdapter.prototype as any;
P.get = async function (k: string) { return store.has(k) ? JSON.parse(JSON.stringify(store.get(k))) : null; };
P.set = async function (k: string, v: unknown) { store.set(k, JSON.parse(JSON.stringify(v))); };
P.delete = async function (k: string) { store.delete(k); };
P.setIfMatches = async function (k: string, ok: any, entries: [string, unknown][]) { if (!ok(store.has(k) ? store.get(k) : null)) return false; for (const [x, y] of entries) await this.set(x, y); return true; };
const ls = require('cc').sys.localStorage; const s0 = ls.setItem.bind(ls), r0 = ls.removeItem.bind(ls);
ls.setItem = (k: string, v: any) => { mirror.set(k, String(v)); s0(k, v); };
ls.removeItem = (k: string) => { mirror.delete(k); r0(k); };
const data = (n: string): any => JSON.parse(readFileSync(join(__dirname, '../assets/resources', n + '.json'), 'utf8'));
const pending: Promise<any>[] = []; const claims: any[] = [];
(global as any).__init = async (services: any, session: any) => {
    const s = services() as any; await s.loadRewardConfig();
    require('../assets/scripts/core/systems/annual_ranking/AnnualRankingManager').AnnualRankingManager.getInstance().setConfig(data('data/annual-ranking-config'));
    if (NOPAY) { const cmd = s.api.cmd.bind(s.api); s.api.cmd = async (n: string, p: any) => { if (n === 'reward.claim') throw new Error('qa: 斷在入帳前'); return cmd(n, p); }; }
    const panels = require('../assets/scripts/ui/scenes/lobby/LobbySeasonPanels');
    const ctx: any = { panelT: (k: string) => k, generals: data('data/generals'), year1Goals: null };
    const { GAME_SESSION_EVENTS } = require('../assets/scripts/core/managers/GameSession');
    s.event.on(GAME_SESSION_EVENTS.YearEnded, (p: any) => { if (p?.year > 0) pending.push(panels.settleYearEndReward(ctx, p.year).claim.then((c: any) => claims.push([p.year, c.ok, c.silver]))); });
};
(global as any).__dump = async (session: any) => {
    await Promise.all(pending.splice(0)); await new Promise((r) => setTimeout(r, 50));
    const t = `Y${session.gameTime.currentYear}S${session.gameTime.currentSeason}`;
    const name = t === 'Y1S1' ? 'start' : t === 'Y2S1' ? (NOPAY ? 'cernopay' : 'cer') : t === 'Y2S3' ? 'mid' : t === 'Y5S1' ? 'late' : '';
    if (!name || (NOPAY && name !== 'cernopay')) return;
    await session.save();
    writeFileSync(join(OUT, `v65-${name}.json`), JSON.stringify({ name, note: `fe7 ${t}`, store: [...store], ls: [...mirror], info: { claims } }));
    process.stdout.write(`dump ${name} ${t} claims=${JSON.stringify(claims)}\n`);
};
require('./zzDrv').playTenYears().then((r: any) => { process.stdout.write(`done Y${r.reached.currentYear} stuck=${r.stuck} errors=${r.errors.slice(0, 3)}\n`); process.exit(0); }).catch((e: any) => { process.stdout.write(String(e.stack)); process.exit(1); });
