// @spec-source -> lobby weather and sunbeams (2026-12-24)
/**
 * HallSunBeamLayer - draws the lobby sunbeams (thin shell over core/systems/HallWeather).
 *
 * Geometry is tessellated once per change into two Graphics nodes; the animation only
 * changes node opacity. No touch listeners, so input passes through.
 */
import { _decorator, Color, Component, Graphics, Node, sys, UIOpacity, UITransform } from 'cc';
import {
    buildSunBeams,
    HallWeather,
    NEW_FRAME_GUARD,
    stepFrameGuard,
    sunBeamBreath,
    sunBeamDeviceTier,
    SunBeamTier,
    sunBeamTier,
} from '../../core/systems/HallWeather';
import { loadReduceMotionPref } from '../../core/systems/BattleSettingsView';

const { ccclass } = _decorator;

/** How often the reduce-motion setting is read again. */
const PREF_CHECK_SEC = 1;

function deviceTier(): SunBeamTier {
    const nav = typeof navigator === 'undefined' ? null : navigator;
    const memoryGb: unknown = nav ? Reflect.get(nav, 'deviceMemory') : undefined;
    return sunBeamDeviceTier({
        isMobile: sys.isMobile,
        memoryGb: typeof memoryGb === 'number' ? memoryGb : undefined,
        cores: nav?.hardwareConcurrency,
    });
}

@ccclass('HallSunBeamLayer')
export class HallSunBeamLayer extends Component {
    private _weather: HallWeather = 'cloudy';
    private _daypart: 'day' | 'night' = 'day';
    private _width = 0;
    private _height = 0;
    private _tier: SunBeamTier = 'off';
    private _groups: { graphics: Graphics; opacity: UIOpacity }[] = [];
    private _time = 0;
    private _prefWait = 0;
    private _guard = NEW_FRAME_GUARD;
    private _drawnKey = '';

    public show(weather: HallWeather, daypart: 'day' | 'night', width: number, height: number): void {
        this._weather = weather;
        this._daypart = daypart;
        this._width = width;
        this._height = height;
        this._apply();
    }

    public get tier(): SunBeamTier {
        return this._tier;
    }

    protected update(dt: number): void {
        this._prefWait += dt;
        if (this._prefWait >= PREF_CHECK_SEC) {
            this._prefWait = 0;
            this._apply();
        }
        if (this._tier === 'off') return;
        this._guard = stepFrameGuard(this._guard, dt);
        if (this._guard.slow) {
            this._apply();
            return;
        }
        // Lite tier stays still.
        if (this._tier !== 'full') return;
        this._time += dt;
        this._groups.forEach((g, i) => { g.opacity.opacity = sunBeamBreath(this._time, i === 0 ? 0 : 1); });
    }

    private _apply(): void {
        this._tier = sunBeamTier({
            weather: this._weather,
            daypart: this._daypart,
            reduceMotion: loadReduceMotionPref(),
            deviceTier: this._guard.slow ? 'off' : deviceTier(),
        });
        const key = `${this._tier}|${this._width}|${this._height}`;
        if (key === this._drawnKey) return;
        this._drawnKey = key;
        const quads = buildSunBeams(this._width, this._height, this._tier);
        if (quads.length > 0 && this._groups.length === 0) this._createGroups();
        const color = new Color();
        this._groups.forEach((group, index) => {
            const g = group.graphics;
            g.clear();
            group.opacity.opacity = 255;
            for (const q of quads) {
                if (q.group !== index) continue;
                color.set(255, 238, 184, q.alpha);
                g.fillColor = color;
                const [x0, y0, x1, y1, x2, y2, x3, y3] = q.points;
                g.moveTo(x0, y0);
                g.lineTo(x1, y1);
                g.lineTo(x2, y2);
                g.lineTo(x3, y3);
                g.close();
                g.fill();
            }
        });
    }

    private _createGroups(): void {
        for (let i = 0; i < 2; i++) {
            const node = new Node(`SunBeams${i}`);
            node.layer = this.node.layer;
            node.addComponent(UITransform);
            const opacity = node.addComponent(UIOpacity);
            const graphics = node.addComponent(Graphics);
            this.node.addChild(node);
            this._groups.push({ graphics, opacity });
        }
    }
}
