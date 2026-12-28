import * as fs from 'fs';
import * as path from 'path';
import { TestSuite } from './TestRunner';
import { Weather } from '../assets/scripts/shared/CommonEnums';
import { weatherSortieLine } from '../assets/scripts/core/systems/WeatherEffectText';
import { checkTacticWeather, FIRE_TAG } from '../assets/scripts/core/systems/WeatherTacticRestriction';

const root = path.resolve(__dirname, '..');

export function createSortieWeatherLineSuite(): TestSuite {
    const suite = new TestSuite('出戰前天氣一行');
    suite.test('每種天氣都有名稱與一句影響，禁火的天氣寫火計禁用', () => {
        for (const weather of Object.values(Weather) as Weather[]) {
            const line = weatherSortieLine(weather, (key) => key);
            if (!line.includes('：') || line.endsWith('：')) throw new Error(`${weather} 少了影響：${line}`);
            const banned = !checkTacticWeather([FIRE_TAG], weather).allowed;
            if (banned !== line.includes('火計禁用')) throw new Error(`${weather} 禁火描述不符：${line}`);
        }
    });
    suite.test('直橫兩份編制版面都有天氣列，且不壓到上下元件', () => {
        for (const name of ['sortie-setup-main', 'sortie-setup-main.portrait']) {
            const spec = JSON.parse(fs.readFileSync(path.join(root, `assets/resources/ui-spec/layouts/${name}.json`), 'utf8'));
            const boxes: Array<{ name: string; left: number; top: number; width: number; height: number; children?: unknown[] }> = [];
            const walk = (node: { name?: string; widget?: { left?: number; right?: number; top?: number }; width?: number; height?: number; children?: unknown[] }): void => {
                if (node.name === 'SortieSetupCard' || node.name === 'SortiePanel') {
                    for (const child of (node.children ?? []) as Array<typeof node>) {
                        if (child.name !== 'SortiePanel') boxes.push({ name: child.name ?? '', left: child.widget?.left ?? (child.widget?.right === undefined ? 0 : (node.width ?? 0) - child.widget.right - (child.width ?? 0)), top: child.widget?.top ?? 0, width: child.width ?? 0, height: child.height ?? 0 });
                    }
                }
                for (const child of (node.children ?? []) as Array<typeof node>) walk(child);
            };
            walk(spec.root ?? spec);
            const line = boxes.find((b) => b.name === 'SortieWeather');
            if (!line) throw new Error(`${name} 沒有天氣列`);
            const hit = boxes.filter((b) => b !== line && b.name !== 'SortieExplainSlot' && b.width > 1
                && b.left < line.left + line.width && line.left < b.left + b.width && b.top < line.top + line.height && line.top < b.top + b.height);
            if (hit.length) throw new Error(`${name} 天氣列壓到 ${hit.map((b) => b.name).join('、')}`);
        }
    });
    return suite;
}
