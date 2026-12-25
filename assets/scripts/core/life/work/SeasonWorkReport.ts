/**
 * SeasonWorkReport — 季報「武將們這季的工作」段落文字（純函式；錢已在換季發薪時入帳，這裡只顯示）。
 * 挑哪 3 位、配哪件小事都由季數與武將 id 決定，不存檔、可重現。
 */
import { GENERAL_WORK, type JobId, type SeasonWorkLine } from './GeneralShift';
import { WORK_SKILLS } from './WorkSkills';
import { parseWorkEvents, pickWorkEvent, WORK_EVENTS_RAW } from './WorkEvents';

export type SeasonWorkTr = (key: string, zhTW: string, ...args: string[]) => string;

const SHOWN = 3;

const JOB_ZH: Readonly<Record<JobId, string>> = {
    smith: '打鐵', herb: '藥鋪抓藥', clinic: '醫館坐診', tavern: '酒樓掌勺跑堂', tea: '茶館茶博士', grocery: '雜貨鋪看店',
    ferry: '渡口撐船', teach: '書院教書', copy: '書坊抄書', clerk: '衙門文書', drill: '軍營教頭', escort: '鏢局走鏢',
    stable: '馬廄養馬', farm: '農田耕作', tailor: '裁縫染織', wood: '木匠作坊', troupe: '戲班登台', story: '說書',
    ledger: '當鋪帳房估價', kitchen: '客棧後廚', guard: '守城巡牆', govern: '上朝批公文', qin: '府中教琴', silk: '布莊掌事',
    star: '觀星卜卦', library: '府庫藏書整理', wild: '山林打獵採集',
};

const TALES: readonly string[] = [
    '午飯多吃了一碗，老闆裝作沒看見',
    '下工前把工具排得整整齊齊',
    '被街坊誇了一句，偷偷笑了半天',
    '差點遲到，一路跑著去',
    '教了新來的夥計一招',
    '撿到一枚銅錢，物歸原主',
];
const QUARREL_TALE = '心裡還惦著那場吵架，做事慢了半拍';

const EVENTS = parseWorkEvents(WORK_EVENTS_RAW, new Set(Object.values(GENERAL_WORK.jobNames)));
if (EVENTS.errors.length > 0) console.warn(`[WorkEvents] 跳過壞資料：${EVENTS.errors.join('；')}`);

/** 固定雜湊（FNV-1a） */
function hashOf(text: string): number {
    let h = 2166136261;
    for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619) >>> 0;
    return h;
}

/** 沒人上班回空陣列 */
export function seasonWorkReportLines(
    work: readonly SeasonWorkLine[] | undefined,
    season: number,
    nameOf: (generalId: string) => string,
    tr: SeasonWorkTr,
): string[] {
    const paid = (work ?? []).filter((l) => l.note !== 'away');
    if (paid.length === 0) return [];
    const total = paid.reduce((sum, l) => sum + l.gold, 0);
    const rank = (l: SeasonWorkLine): number => hashOf(`report|${season}|${l.generalId}`);
    const picked = [...paid].sort((a, b) => rank(a) - rank(b) || a.generalId.localeCompare(b.generalId)).slice(0, SHOWN);
    return [
        tr('ui.payroll.work.title', '【武將們這季的工作】'),
        tr('ui.payroll.work.summary', '{0} 人上班，一共賺了 {1} 金（工錢歸本人）', String(paid.length), String(total)),
        ...picked.map((l) => {
            const i = hashOf(`tale|${season}|${l.generalId}`) % TALES.length;
            // 吵架的那句優先；這工作有小事件就用事件，沒有用通用小事
            const event = pickWorkEvent(EVENTS.events, GENERAL_WORK.jobNames[l.jobId] ?? '', l.generalId, season);
            const tale = l.note === 'quarrel'
                ? tr('ui.payroll.work.tale.quarrel', QUARREL_TALE)
                : event
                    ? tr('ui.payroll.work.event', '「{0}」{1}', tr(`life.workevent.${event.id}.title`, event.title), tr(`life.workevent.${event.id}.summary`, event.summary))
                    : tr(`ui.payroll.work.tale.${i + 1}`, TALES[i]);
            return tr('ui.payroll.work.line', '{0}（{1}）：{2}', nameOf(l.generalId),
                tr(`life.job.${l.jobId}.working`, `${JOB_ZH[l.jobId]}中`), tale);
        }),
        // 發動的打工特技：每招一行，列第一位，其餘只寫人數
        ...Object.keys(WORK_SKILLS).flatMap((key) => {
            const id = key as keyof typeof WORK_SKILLS;
            const users = paid.filter((l) => l.skills?.includes(id)).map((l) => l.generalId).sort();
            if (users.length === 0) return [];
            const who = users.length === 1 ? nameOf(users[0]) : tr('ui.payroll.work.skill.many', '{0}等 {1} 人', nameOf(users[0]), String(users.length));
            return [tr('ui.payroll.work.skill', '{0}使出「{1}」：{2}', who,
                tr(`life.workskill.${id}.name`, WORK_SKILLS[id].name), tr(`life.workskill.${id}.effect`, WORK_SKILLS[id].effect))];
        }),
    ];
}
