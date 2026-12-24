/**
 * DetailFindButtonRule — pure rules for the find-person button on the general detail panel.
 *
 * The button should only appear on the dojo page, which lives inside the Bloodline (命) main tab.
 * Kept free of cc imports so it can be unit tested under Node.
 */

/** Sub tab keys of the lineage pages: 'tree' = 傳承, 'house' = 道場 */
export type LineageSubTab = 'tree' | 'house';

/**
 * True when the dojo page is on screen: either the dojo sub tab is selected,
 * or the "browse other dojos" list is open (it is a dojo view).
 */
export function isLineageDojoPageShown(subTab: LineageSubTab, browsing: boolean): boolean {
    return browsing || subTab === 'house';
}

/** The detail panel find button shows only on the Bloodline main tab while the dojo page is shown. */
export function isDetailFindButtonVisible(mainTab: string | null, dojoPageShown: boolean): boolean {
    return mainTab === 'Bloodline' && dojoPageShown;
}
