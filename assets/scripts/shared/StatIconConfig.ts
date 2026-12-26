/**
 * StatIconConfig — 五維的圖示與代表色。名冊、編制、學府要畫五維時都讀這一份，換圖換色只改這裡。
 * 順序固定：武力、統率、智力、政治、魅力。純資料，不依賴 cc。
 *
 * Unity 對照：一份 ScriptableObject 對照表。
 */
const icon = (name: string): string => `ui/stat-icons/stat_${name}/texture`;

export const STAT_ICONS = [
    { id: 'str', icon: icon('str'), color: '#e8473b' },
    { id: 'lea', icon: icon('ldr'), color: '#3f8cf0' },
    { id: 'int', icon: icon('int'), color: '#9a66e6' },
    { id: 'pol', icon: icon('pol'), color: '#34b563' },
    { id: 'cha', icon: icon('cha'), color: '#ee62a2' },
] as const;
