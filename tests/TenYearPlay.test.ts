/**
 * TenYearPlay — 從新存檔不開畫面一路玩（預設只跑 firstYearRework 開；TEN_FY_OFF=1 加跑關的那份）。流程與捷徑見 TenYearPlayDriver.ts。
 *
 * TEN_MAP=1：在子行程內打開大地圖總開關並記來攻（TEN_REL 注入交情、TEN_SEED 換種子）；頻率規則未實作，只印統計、不斷言。
 * 預設只跑 1 年冒煙；TEN_YEAR=1 跑十年並印逐年表（TEN_YEARS 可改年數，例如 20 才看得到親生子嗣上陣）。
 * 驅動放在子行程：它會換掉彈窗、亂數、時鐘與 services 單例，不能污染同一行程的其他套件。
 */
import { execFileSync } from 'child_process';
import { mkdtempSync, readFileSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { assert, TestSuite } from './TestRunner';
import { yearTable } from './TenYearPlayReport';

const FULL = process.env.TEN_YEAR === '1';
const YEARS = FULL ? Number(process.env.TEN_YEARS || 10) : 1;

function play(fy: boolean): any {
    const dir = mkdtempSync(join(tmpdir(), 'ten-year-'));
    const out = join(dir, 'result.json');
    try {
        execFileSync(process.execPath, [
            '-r', 'ts-node/register/transpile-only',
            '-r', join(__dirname, 'register-cc-test-stub.js'),
            '-r', join(__dirname, 'register-tsconfig-test-paths.js'),
            join(__dirname, 'TenYearPlayDriver.ts'),
        ], {
            cwd: join(__dirname, '..'),
            env: { ...process.env, TS_NODE_PROJECT: join(__dirname, '..', 'tsconfig.test.json'), TEN_FY: fy ? '1' : '0', TEN_YEARS: String(YEARS), TEN_OUT: out, TEN_LOG: '' },
            stdio: ['ignore', 'ignore', 'pipe'],
            timeout: 900000,
        });
        return JSON.parse(readFileSync(out, 'utf8'));
    } finally {
        rmSync(dir, { recursive: true, force: true });
    }
}

export function createTenYearPlaySuite(): TestSuite {
    const suite = new TestSuite(`TenYearPlay (新檔玩 ${YEARS} 年)`);
    for (const fy of process.env.TEN_FY_OFF === '1' ? [true, false] : [true]) {
        suite.test(`firstYearRework ${fy ? '開' : '關'}：${YEARS} 年走完，每季都能換季`, () => {
            const r = play(fy);
            if (FULL) process.stdout.write(yearTable(r));
            if (process.env.TEN_MAP === '1') {
                assert.isTrue(r.map?.on === true, '大地圖總開關沒打開');
                process.stdout.write(`TEN_MAP 來攻 ${JSON.stringify(r.map.invasions.map((i: any) => `Y${i.y}S${i.s}:${i.kind}:${i.id}`))} 諸侯對玩家宣戰=${r.map.warsOnPlayer}\n`);
            }
            assert.equals(null, r.stuck, String(r.stuck));
            assert.equals(YEARS * 4, r.seasons.length);
            assert.equals(YEARS + 1, r.reached.currentYear);
            assert.equals(0, r.errors.length, r.errors.join(' | '));
            assert.isTrue(r.seasons.every((s: any) => s.can.length > 0), '每季至少有一件事可做');
            assert.isTrue(r.saveChecks.length === YEARS && r.saveChecks.every((c: any) => c.loaded), '每年存讀檔成功');
            // 祖茂託付的孩子：第一年冬夜襲後入冊（新流程才有）
            if (fy) assert.isTrue(r.heirLog.length > 0, '託付的孩子沒有入冊');
            // 使用者定案：第 9 年 15 歲入學、第 10 年 16 歲領兵（只在跑滿十年時查）
            if (fy && YEARS >= 10) {
                assert.isTrue(r.seasons.some((s: any) => s.y === 9 && s.done.some((d: string) => d === '入學:child_first_year_entrusted')), '第 9 年沒有送學府');
                assert.isTrue(r.seasons.some((s: any) => s.y === 10 && s.heir?.age >= 16 && s.heir.deployable), '第 10 年 16 歲不能出戰');
                assert.isTrue(r.heirBattles.some((b: any) => b.y === 10 && b.lead === 'child_first_year_entrusted'), '第 10 年沒有領兵出戰');
            }
        });
    }
    return suite;
}
