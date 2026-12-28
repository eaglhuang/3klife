#!/usr/bin/env python3
# 把 tests/TenYearPlayDriver.ts 的整場代打（雙方 AI）抽成 tests/scene-smoke/fight.ts，給走查用。倉庫根目錄執行。
# MAXTURN=0 → 開打即撤退（拿來走「敗」這條）。
src = open('tests/TenYearPlayDriver.ts', encoding='utf-8').read()
body = src[src.index('    // ── 戰鬥 ──'):src.index('    const waitLaunch = async')]
body = body.replace('turns < 60', 'turns < Number(process.env.MAXTURN ?? 60)')
body = body.replace("require('../assets/", "require('../../assets/")
# 同一局連打多場：認領代號要每場不同，否則第二場起被當成重複結算、不入帳
body = body.replace("battleClaimId: 'ten-' + seed", "battleClaimId: 'ten-' + seed + '-' + (globalThis.__fightN = (globalThis.__fightN || 0) + 1)")
head = '''// @ts-nocheck
import { readFileSync } from 'fs';
import { services } from '../../assets/scripts/core/managers/ServiceLoader';
const data = (n: string): any => JSON.parse(readFileSync(`assets/resources/${n}.json`, 'utf8'));
function seeded(seed: number): () => number { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export async function runFight(p: any): Promise<any> {
    const session: any = services().session;
    const rand = Math.random; const errors: string[] = []; const log = (..._a: any[]) => undefined;
'''
open('tests/scene-smoke/fight.ts', 'w', encoding='utf-8').write(head + body + '    const r = await fight(p);\n    return { ...r, errors };\n}\n')
