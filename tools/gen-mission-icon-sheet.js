// 產生任務圖示小圖集（資源、經驗、名聲、寶箱等）。用法：node tools/gen-mission-icon-sheet.js [chrome.exe 路徑]
// 5x4 格、每格 96px；格子順序必須與 assets/scripts/ui/mission/MissionIconModel.ts 的 MISSION_ICONS 相同（測試會比對）。
const path = require('path');
const puppeteer = require('puppeteer-core');

const CHROME = process.argv[2] || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const OUT = path.join(__dirname, '../assets/resources/ui/mission-icons/mission_icon_sheet.png');
const CELL = 96, COLS = 5, ROWS = 4;
const K = 'stroke="#2a180c" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"';
const LOCK = '<path d="M13 12h6v6h-6z" fill="#ffd968" stroke="#2a180c" stroke-width="1.4"/>';
const GEM = '<path d="M16 10l5 5-5 6-5-6z" fill="#ff7d6b" stroke="#2a180c" stroke-width="1.4"/><path d="M11 15h10" stroke="#fff" stroke-width="1"/>';
const ASK = '<circle cx="16" cy="17" r="6.5" fill="#fff2cf" stroke="#2a180c" stroke-width="1.4"/><path d="M13.9 15.6q0-2.2 2.1-2.2t2.1 2q0 1.3-2.1 2.2v.9M16 20.7v.2" fill="none" stroke="#5c4188" stroke-width="1.9" stroke-linecap="round"/>';
const chest = (lid, body, trim, mark, scale = 1) => `<g transform="translate(16 17) scale(${scale}) translate(-16 -16)"><path d="M4 14q0-8 8-8h8q8 0 8 8z" fill="${lid}" ${K}/><path d="M4 14h24v12H4z" fill="${body}" ${K}/><path d="M9 7V26M23 7V26" stroke="${trim}" stroke-width="2"/>${mark}</g>`;
const coins = (a, b, c, mark) => `<ellipse cx="16" cy="22" rx="11" ry="6" fill="${a}" ${K}/><ellipse cx="16" cy="17" rx="11" ry="6" fill="${b}" ${K}/><ellipse cx="16" cy="12" rx="11" ry="6" fill="${c}" ${K}/>${mark}`;
const star = (fill) => `<path d="M16 8l1.8 3.8 4.2.5-3.1 2.900.8 4.100-3.700-2-3.700 2 .8-4.100-3.100-2.900 4.200-.5z" fill="${fill}" stroke="#2a180c" stroke-width="1" stroke-linejoin="round"/>`;
const ICONS = [
    ['grain', `<path d="M9 10q7 4 14 0 5 8 3 15-1 3-5 3H11q-4 0-5-3-2-7 3-15z" fill="#d8ae6b" ${K}/><path d="M9 10Q8 6 11 4q5 2 10 0 3 2 2 6-7 4-14 0z" fill="#f0cf8d" ${K}/><path d="M16 25v-9M16 19q-4 0-4-4 4 0 4 4zM16 19q4 0 4-4-4 0-4 4zM16 23q-4 0-4-4 4 0 4 4zM16 23q4 0 4-4-4 0-4 4z" fill="#7d5316" stroke="#7d5316"/>`],
    ['troops', `<path d="M16 8Q13 5 16 2q6 0 8 5-4-1-8 1z" fill="#d9534a" ${K}/><path d="M6 20Q6 8 16 8t10 12z" fill="#9db4c9" ${K}/><path d="M16 8v12" ${K}/><path d="M6 20h6l1 8q-6-1-7-8zM26 20h-6l-1 8q6-1 7-8z" fill="#6f8aa3" ${K}/><path d="M4.500 20h23" stroke="#f6cf6a" stroke-width="3" stroke-linecap="round"/>`],
    ['gold', coins('#c8892a', '#e0a63b', '#ffd968', '<path d="M13 10.5h6v3h-6z" fill="#a86a17"/>')],
    ['silver', `<path d="M3 13q4 1 6-2 7 3 14 0 2 3 6 2 0 9-7 12H10Q3 22 3 13z" fill="#c9d3dc" ${K}/><ellipse cx="16" cy="11.500" rx="7.500" ry="3.500" fill="#f2f6fa" ${K}/><path d="M9 20q7 3 14 0" fill="none" stroke="#8796a5" stroke-width="1.800" stroke-linecap="round"/>`],
    ['fame', `<path d="M7 3h18v26l-9-6-9 6z" fill="#d9534a" ${K}/>${star('#ffe08a')}`],
    ['generalExp', `<path d="M5 7q6-3 11 1 5-4 11-1v18q-6-3-11 1-5-4-11-1z" fill="#8fd0a0" ${K}/><path d="M16 8v18" ${K}/><path d="M8 12h5M8 16h5M19 12h5M19 16h5" stroke="#2f6b3d" stroke-width="1.8" stroke-linecap="round"/>`],
    ['officerExp', `<path d="M3 13q4-2 5 1h16q1-3 5-1-1 5-5 5H8q-4 0-5-5z" fill="#4a4e66" ${K}/><path d="M8 18q0-13 8-13t8 13z" fill="#646a8c" ${K}/><path d="M7 18h18v4H7z" fill="#ffd968" ${K}/><circle cx="16" cy="13" r="2.600" fill="#7fe0c0" ${K}/>`],
    ['friend', `<path d="M16 27Q4 19 4 11.5 4 6 9.500 6 14 6 16 10q2-4 6.500-4Q28 6 28 11.500 28 19 16 27z" fill="#f2788b" ${K}/><path d="M8 11q.5-2 2.500-2" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round"/>`],
    ['time', `<path d="M10 5h12v4q0 4-5 7 5 3 5 7v4H10v-4q0-4 5-7-5-3-5-7z" fill="#cfe4ea" ${K}/><path d="M12 9h8q-1 3-4 5-3-2-4-5zM12 26q0-4 4-5 4 1 4 5z" fill="#e6b24c"/><path d="M8 4h16M8 28h16" stroke="#f1ddb0" stroke-width="3" stroke-linecap="round"/>`],
    ['energy', `<path d="M18 3L7 18h7l-2 11 13-16h-8z" fill="#ffd866" ${K}/>`],
    ['scout', `<path d="M6 15a9 9 0 1 1 9 9q-2 0-4-.9L5 26l1.6-5.2Q6 18 6 15z" fill="#f6e3b4" ${K}/><path d="M12.5 13q0-3 3-3t3 2.700q0 2-3 3.300v1.500M15.500 20v.5" fill="none" stroke="#7d5316" stroke-width="2.200" stroke-linecap="round"/>`],
    ['chestSmall', chest('#a8672f', '#8a4f22', '#d9b36a', LOCK, 0.86)],
    ['chestMedium', chest('#b8c4cf', '#8795a3', '#f2f6fa', LOCK, 0.98)],
    ['chestLarge', chest('#ffd968', '#d99a2b', '#fff3c4', GEM, 1.1)],
    ['chestSecret', chest('#7a5aa8', '#5c4188', '#f6cf6a', ASK, 1.04)],
    ['injured', `<rect x="3" y="11" width="26" height="10" rx="5" transform="rotate(-35 16 16)" fill="#f3cfa0" ${K}/><path d="M16 12.500v7M12.500 16h7" stroke="#c0392b" stroke-width="2.600" stroke-linecap="round"/>`],
    ['relationDown', `<path d="M16 27Q4 19 4 11.5 4 6 9.500 6 14 6 16 10q2-4 6.500-4Q28 6 28 11.500 28 19 16 27z" fill="#8d93a8" ${K}/><path d="M17 9l-3 6 4 3-3 6" fill="none" ${K}/>`],
    ['gems', `<circle cx="16" cy="5.2" r="2.6" fill="none" stroke="#2a180c" stroke-width="3.6"/><circle cx="16" cy="5.2" r="2.6" fill="none" stroke="#d9534a" stroke-width="1.8"/><circle cx="16" cy="17.5" r="7.85" fill="none" stroke="#2a180c" stroke-width="8.9"/><circle cx="16" cy="17.5" r="7.85" fill="none" stroke="#2f9e86" stroke-width="5.7"/><circle cx="16" cy="17.15" r="7.85" fill="none" stroke="#5fd0b0" stroke-width="3.5"/><g fill="#2f9e86"><circle cx="23.30" cy="20.22" r=".95"/><circle cx="19.02" cy="24.50" r=".95"/><circle cx="12.98" cy="24.50" r=".95"/><circle cx="8.70" cy="20.22" r=".95"/><circle cx="8.70" cy="14.18" r=".95"/><circle cx="12.98" cy="9.90" r=".95"/><circle cx="19.02" cy="9.90" r=".95"/><circle cx="23.30" cy="14.18" r=".95"/></g><path d="M7.64 14.46A8.9 8.9 0 0 1 14.76 8.69" fill="none" stroke="#eafff6" stroke-width="1.7" stroke-linecap="round"/>`],
];

async function main() {
    const cells = ICONS.map(([id, body], i) => `<svg x="${(i % COLS) * CELL + 4}" y="${Math.floor(i / COLS) * CELL + 4}" width="${CELL - 8}" height="${CELL - 8}" viewBox="0 0 32 32"><title>${id}</title>${body}</svg>`).join('');
    const html = `<body style="margin:0;background:transparent"><svg xmlns="http://www.w3.org/2000/svg" style="display:block" width="${CELL * COLS}" height="${CELL * ROWS}">${cells}</svg></body>`;
    const browser = await puppeteer.launch({ executablePath: CHROME, headless: 'new' });
    const proc = browser.process();
    try {
        const page = await browser.newPage();
        await page.setViewport({ width: CELL * COLS, height: CELL * ROWS });
        await page.setContent(html);
        await page.screenshot({ path: OUT, omitBackground: true });
    } finally {
        await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 4000))]);
        if (proc) proc.kill();
    }
}
main().then(() => process.exit(0), (e) => { console.error(e); process.exit(1); });
