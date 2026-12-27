/**
 * TenYearPlayReport — TenYearPlayDriver 結果轉逐年表（Markdown）。
 *
 * 件數算法：每季開始依序問真服務「這一類現在做不做得到」，做得到計 1（同一類不管幾個對象都只算 1）。類別：
 *   大街相遇、內政、行會雜差、手藝修習、金幣招募、招募券抽卡、季事件抉擇、媒人說親、結緣、子嗣開獎抉擇、
 *   抓周／及冠、送學府、任務派遣、領地升級、出征新關或重打舊關（二擇一）、年終守城。
 * 沒探的：市集／商店、元寶抽卡、交友送禮、出遊、道場、俘虜、官職、酒宴、編隊養成。
 * 「無新內容季」＝那一季沒有：出征新關、送學府、年終守城、大街相遇、子嗣開獎、抓周／及冠。
 */
const NEW_CONTENT = ['出征新關', '送學府', '年終守城', '大街相遇', '子嗣開獎抉擇', '抓周／及冠'];

export function yearTable(r: any): string {
    const rows = [
        `\n### firstYearRework ${r.fy ? '開' : '關'}（到第 ${r.reached.currentYear} 年第 ${r.reached.currentSeason} 季；卡住：${r.stuck ?? '無'}）\n`,
        '| 年 | 春/夏/秋/冬件數 | 無新內容季 | 勝/戰 | 糧草 起>迄(低) | 兵源 起>迄(低) | 銀兩 起>迄(低) | 金 起>迄(低) | 招募券 起>迄 | 入學令 起>迄 | 主將精力 低 | 民心 迄 |',
        '|---|---|---|---|---|---|---|---|---|---|---|---|',
    ];
    const years = Array.from(new Set<number>(r.seasons.map((s: any) => s.y)));
    for (const y of years) {
        const ss = r.seasons.filter((s: any) => s.y === y);
        const first = ss[0].start; const last = ss[ss.length - 1].end;
        const low = (k: string) => Math.min(...ss.flatMap((s: any) => [s.start[k], s.end?.[k]]).filter((v: any) => typeof v === 'number'));
        const span = (k: string) => `${first[k]}>${last[k]}(${low(k)})`;
        const battles = ss.flatMap((s: any) => s.battles);
        const blank = ss.filter((s: any) => !s.can.some((c: string) => NEW_CONTENT.includes(c))).length;
        rows.push(`| ${y} | ${ss.map((s: any) => s.can.length).join('/')} | ${blank} | ${battles.filter((b: any) => b.result === 'player-win').length}/${battles.length} | ${span('food')} | ${span('troops')} | ${span('silver')} | ${span('gold')} | ${first.tickets}>${last.tickets} | ${first.tokens}>${last.tokens} | ${low('leadVit')} | ${last.morale} |`);
    }
    return rows.join('\n') + '\n';
}

/** 逐季清單：可做哪幾件 */
export function seasonList(r: any): string {
    return r.seasons.map((s: any) => `- Y${s.y}S${s.s}（${s.can.length}）：${s.can.join('、')}`).join('\n') + '\n';
}
