'use strict';
/**
 * chrome-sandbox-guard.js
 *
 * Chrome 沙箱強制：禁止關沙箱旗標、啟動後以 /proc 證據驗證沙箱真的開著。
 * 沙箱開不起來就明確失敗，不靜默降級。僅支援 Linux（/proc）。
 */
const fs = require('fs');

const FORBIDDEN_FLAGS = [
    '--no-sandbox',
    '--disable-setuid-sandbox',
    '--disable-gpu-sandbox',
    '--disable-seccomp-filter-sandbox',
    '--disable-namespace-sandbox',
    '--single-process',
    '--in-process-gpu',
];

function findForbiddenFlags(args) {
    return (args || []).filter((arg) => FORBIDDEN_FLAGS.includes(String(arg).split('=')[0]));
}

function assertNoForbiddenFlags(args) {
    const bad = findForbiddenFlags(args);
    if (bad.length > 0) {
        throw new Error(`[sandbox-guard] 禁止關閉 Chrome 沙箱的旗標：${bad.join(' ')}`);
    }
}

function readProc(pid) {
    const out = { pid, cmdline: '', seccomp: null, noNewPrivs: null };
    try {
        out.cmdline = fs.readFileSync(`/proc/${pid}/cmdline`, 'utf8').split('\0').filter(Boolean).join(' ');
        const status = fs.readFileSync(`/proc/${pid}/status`, 'utf8');
        const seccomp = status.match(/^Seccomp:\s*(\d+)/m);
        const nnp = status.match(/^NoNewPrivs:\s*(\d+)/m);
        out.seccomp = seccomp ? Number(seccomp[1]) : null;
        out.noNewPrivs = nnp ? Number(nnp[1]) : null;
    } catch (error) {
        out.error = String(error.message || error);
    }
    return out;
}

function listChildPids(rootPid) {
    const found = [];
    for (const name of fs.readdirSync('/proc')) {
        if (!/^\d+$/.test(name)) continue;
        try {
            const stat = fs.readFileSync(`/proc/${name}/stat`, 'utf8');
            const ppid = Number(stat.slice(stat.lastIndexOf(')') + 2).split(' ')[1]);
            found.push({ pid: Number(name), ppid });
        } catch (_e) { /* process gone */ }
    }
    const result = [];
    const queue = [rootPid];
    while (queue.length) {
        const cur = queue.shift();
        for (const p of found) {
            if (p.ppid === cur) {
                result.push(p.pid);
                queue.push(p.pid);
            }
        }
    }
    return result;
}

/**
 * 驗證已啟動的 puppeteer browser。回傳證據物件，verdict 為 PASS/FAIL。
 * 需至少一個 renderer（--type=renderer），其 Seccomp=2 且 NoNewPrivs=1，
 * 且整棵行程樹沒有關沙箱旗標。
 */
function collectSandboxEvidence(browser) {
    const proc = browser.process();
    const failures = [];
    if (!proc || !proc.pid) {
        return { verdict: 'FAIL', failures: ['no browser process'], processes: [] };
    }
    const pids = [proc.pid, ...listChildPids(proc.pid)];
    const processes = pids.map(readProc);
    const renderers = processes.filter((p) => /--type=renderer/.test(p.cmdline));
    for (const p of processes) {
        const bad = findForbiddenFlags(p.cmdline.split(' '));
        if (bad.length) failures.push(`pid ${p.pid} cmdline has ${bad.join(' ')}`);
    }
    if (renderers.length === 0) failures.push('no renderer process found');
    for (const r of renderers) {
        if (r.seccomp !== 2) failures.push(`renderer ${r.pid} Seccomp=${r.seccomp} (expected 2)`);
        if (r.noNewPrivs !== 1) failures.push(`renderer ${r.pid} NoNewPrivs=${r.noNewPrivs} (expected 1)`);
    }
    return {
        verdict: failures.length ? 'FAIL' : 'PASS',
        failures,
        browserCmdline: processes[0] ? processes[0].cmdline : '',
        processes,
    };
}

module.exports = { FORBIDDEN_FLAGS, findForbiddenFlags, assertNoForbiddenFlags, collectSandboxEvidence };
