/**
 * 劇情頁（點店內小人）的按鈕排法：純函式，不碰節點。
 * 規則：原本有「做事」（canDo）的店保持原流程；沒有、但該店有練習熱區時，第一顆放「店內動作」（開練習）；兩者都沒有就只剩「搭話」。
 */

export type FigureStoryKind = 'do' | 'practice' | 'talk';

export interface FigureStoryPlan {
    readonly labels: string[];
    readonly kinds: FigureStoryKind[];
}

export function figureStoryPlan(canDo: boolean, practiceLabel: string | null, doLabel: string, talkLabel: string): FigureStoryPlan {
    const labels: string[] = [];
    const kinds: FigureStoryKind[] = [];
    if (canDo) { labels.push(doLabel); kinds.push('do'); }
    else if (practiceLabel) { labels.push(practiceLabel); kinds.push('practice'); }
    labels.push(talkLabel);
    kinds.push('talk');
    return { labels, kinds };
}
