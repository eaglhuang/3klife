// @spec-source -> lobby weather particles (2026-12-24)
/**
 * AmbientWeatherLayer - reusable weather visuals (thin shell over core/systems/AmbientWeatherFx).
 *
 * Usage: add to a node centred on the screen, then call show(effects, width, height, bright); stop() clears.
 * Rain always has a dark edge; `bright` adds one to the other shapes so particles stay readable on daylight backgrounds.
 * Particles share one Graphics (redrawn at about 30 Hz); each fog bank is drawn once and only moved.
 * No textures, no timers and no touch listeners: it stops with the node and input passes through.
 */
import { _decorator, Color, Component, Graphics, Node, sys, UIOpacity, UITransform } from 'cc';
import {
    AMBIENT_CONFIG,
    AmbientKind,
    AmbientParticle,
    AmbientParticleKind,
    AmbientStyle,
    AmbientTier,
    ambientParticleCount,
    ambientSwayX,
    ambientToneAlpha,
    createLightning,
    LightningState,
    MAPLE_OUTLINE,
    placeOutline,
    SAKURA_OUTLINE,
    SNOW_OUTLINE,
    spawnAmbientParticles,
    stepAmbientParticles,
    stepLightning,
} from '../../core/systems/AmbientWeatherFx';
import { NEW_FRAME_GUARD, stepFrameGuard, sunBeamDeviceTier } from '../../core/systems/HallWeather';
import { HALL_FX_REDRAW_INTERVAL_SEC } from '../../core/systems/HallSeasonFx';
import { loadReduceMotionPref } from '../../core/systems/BattleSettingsView';

const { ccclass } = _decorator;

/** How often the reduce-motion setting is read again. */
const PREF_CHECK_SEC = 1;
/** Soft fog edge: nested ellipses from wide and faint to narrow. */
const FOG_RINGS: readonly number[] = [1, 0.8, 0.6, 0.4];
const SEED = 1224;

function deviceTier(): AmbientTier {
    const nav = typeof navigator === 'undefined' ? null : navigator;
    const memoryGb: unknown = nav ? Reflect.get(nav, 'deviceMemory') : undefined;
    const tier = sunBeamDeviceTier({
        isMobile: sys.isMobile,
        memoryGb: typeof memoryGb === 'number' ? memoryGb : undefined,
        cores: nav?.hardwareConcurrency,
    });
    return tier === 'off' ? 'weak' : tier;
}

interface Batch {
    readonly kind: AmbientParticleKind;
    readonly style: AmbientStyle;
    readonly particles: AmbientParticle[];
}

interface FogBank {
    readonly node: Node;
    readonly particle: AmbientParticle;
}

@ccclass('AmbientWeatherLayer')
export class AmbientWeatherLayer extends Component {
    private _effects: readonly AmbientKind[] = [];
    private _width = 0;
    private _height = 0;
    private _batches: Batch[] = [];
    private _fog: FogBank[] = [];
    private _lightning: LightningState | null = null;
    private _flash = 0;
    private _graphics: Graphics | null = null;
    private _reduceMotion = false;
    private _bright = true;
    private readonly _edge = new Color();
    private _builtKey = '';
    private _pendingDt = 0;
    private _prefWait = 0;
    private _guard = NEW_FRAME_GUARD;
    private readonly _color = new Color();
    private readonly _points: number[] = [];

    public show(effects: readonly AmbientKind[], width: number, height: number, bright = true): void {
        if (bright !== this._bright) this._builtKey = '';
        this._bright = bright;
        this._effects = effects;
        this._width = width;
        this._height = height;
        this._build();
    }

    public stop(): void {
        this.show([], this._width, this._height);
    }

    protected update(dt: number): void {
        if (this._effects.length === 0) return;
        this._prefWait += dt;
        if (this._prefWait >= PREF_CHECK_SEC) {
            this._prefWait = 0;
            this._build();
        }
        if (!this._guard.slow) {
            this._guard = stepFrameGuard(this._guard, dt);
            if (this._guard.slow) this._build();
        }
        this._pendingDt += dt;
        if (this._pendingDt < HALL_FX_REDRAW_INTERVAL_SEC) return;
        const step = Math.min(this._pendingDt, 0.25);
        this._pendingDt = 0;
        const speed = this._reduceMotion ? AMBIENT_CONFIG.reduceMotion.speedScale : 1;
        for (const batch of this._batches) stepAmbientParticles(batch.particles, this._width, this._height, step, speed);
        this._moveFog(step, speed);
        if (this._lightning) {
            this._flash = stepLightning(this._lightning, AMBIENT_CONFIG.lightning, this._width, this._height, step);
        }
        // Fog alone never touches the shared Graphics.
        if (this._batches.length > 0 || this._lightning) this._draw();
    }

    protected onDestroy(): void {
        this._effects = [];
        this._batches = [];
        this._fog = [];
        this._lightning = null;
    }

    /** Respawn only when the visuals, size, device tier or reduce-motion setting change. */
    private _build(): void {
        this._reduceMotion = loadReduceMotionPref();
        const tier = this._guard.slow ? 'weak' : deviceTier();
        const key = `${this._effects.join(',')}|${this._width}|${this._height}|${tier}|${this._reduceMotion}`;
        if (key === this._builtKey) return;
        this._builtKey = key;
        this._batches = [];
        this._lightning = null;
        this._flash = 0;
        this._clearFog();
        this._effects.forEach((kind, index) => {
            if (kind === 'lightning') {
                this._lightning = createLightning(AMBIENT_CONFIG.lightning, SEED);
                return;
            }
            const style = AMBIENT_CONFIG.kinds[kind];
            const count = ambientParticleCount(kind, tier, this._reduceMotion);
            const particles = spawnAmbientParticles(style, count, this._width, this._height, SEED + index);
            if (kind === 'fog') this._createFog(style, particles);
            else this._batches.push({ kind, style, particles });
        });
        this._draw();
    }

    private _createFog(style: AmbientStyle, particles: AmbientParticle[]): void {
        for (const particle of particles) {
            const node = new Node('FogBank');
            node.layer = this.node.layer;
            node.addComponent(UITransform);
            node.addComponent(UIOpacity);
            const g = node.addComponent(Graphics);
            this.node.addChild(node);
            Color.fromHEX(this._color, style.color);
            this._color.a = Math.round(ambientToneAlpha(style, particle.tone) / FOG_RINGS.length);
            g.fillColor = this._color;
            for (const ring of FOG_RINGS) {
                g.ellipse(0, 0, (particle.size / 2) * ring, particle.size * 0.22 * ring);
                g.fill();
            }
            node.setPosition(particle.x, particle.y, 0);
            this._fog.push({ node, particle });
        }
    }

    private _moveFog(dt: number, speed: number): void {
        if (this._fog.length === 0) return;
        stepAmbientParticles(this._fog.map((f) => f.particle), this._width, this._height, dt, speed);
        for (const bank of this._fog) bank.node.setPosition(bank.particle.x, bank.particle.y, 0);
    }

    private _clearFog(): void {
        for (const bank of this._fog) {
            bank.node.removeFromParent();
            bank.node.destroy();
        }
        this._fog = [];
    }

    private _draw(): void {
        if (!this._graphics) {
            if (this._batches.length === 0 && !this._lightning) return;
            this._graphics = this.getComponent(Graphics) ?? this.addComponent(Graphics);
        }
        const g = this._graphics;
        if (!g) return;
        g.clear();
        for (const batch of this._batches) {
            Color.fromHEX(this._color, batch.style.color);
            for (let tone = 0; tone < 3; tone++) {
                this._color.a = ambientToneAlpha(batch.style, tone);
                if (batch.kind === 'rain') this._strokeRain(g, batch, tone);
                else this._fillShapes(g, batch, tone);
            }
        }
        this._drawLightning(g);
    }

    /** Sets the outline stroke for the current batch colour alpha. */
    private _useEdge(g: Graphics, width: number): void {
        const edge = AMBIENT_CONFIG.outline;
        Color.fromHEX(this._edge, edge.color);
        this._edge.a = Math.round(this._color.a * edge.alphaScale);
        g.strokeColor = this._edge;
        g.lineWidth = width;
    }

    private _strokeRain(g: Graphics, batch: Batch, tone: number): void {
        const width = batch.style.lineWidth ?? 4;
        for (const p of batch.particles) {
            if (p.tone !== tone) continue;
            const scale = p.size / Math.hypot(p.vx, p.vy);
            g.moveTo(p.x, p.y);
            g.lineTo(p.x - p.vx * scale, p.y + p.vy * scale);
        }
        // Always edged: the hall floor stays bright even when the daypart is not day.
        this._useEdge(g, width + AMBIENT_CONFIG.outline.width * 2);
        g.stroke();
        g.strokeColor = this._color;
        g.lineWidth = width;
        g.stroke();
    }

    private _fillShapes(g: Graphics, batch: Batch, tone: number): void {
        const { kind, style } = batch;
        const outline = kind === 'maple' ? MAPLE_OUTLINE : kind === 'sakura' ? SAKURA_OUTLINE : SNOW_OUTLINE;
        g.fillColor = this._color;
        for (const p of batch.particles) {
            if (p.tone !== tone) continue;
            const turn = p.phase * style.spin;
            // Snow stays round; petals and leaves tumble.
            const squash = kind === 'snow' ? 1 : 0.35 + 0.65 * Math.abs(Math.cos(turn + p.angle));
            const points = placeOutline(outline, p.x + ambientSwayX(style, p), p.y, p.size, p.angle + turn * 0.5, squash, this._points);
            g.moveTo(points[0], points[1]);
            for (let i = 2; i < points.length; i += 2) g.lineTo(points[i], points[i + 1]);
            g.close();
        }
        // Stroke first: the fill covers the inner half of the edge.
        if (this._bright) {
            // 雪花小而柔：描邊只留細細一圈
            this._useEdge(g, AMBIENT_CONFIG.outline.width * (kind === 'snow' ? 1 : 2));
            g.stroke();
        }
        g.fill();
    }

    private _drawLightning(g: Graphics): void {
        if (this._flash <= 0 || !this._lightning) return;
        const style = AMBIENT_CONFIG.lightning;
        const scale = this._reduceMotion ? AMBIENT_CONFIG.reduceMotion.flashScale : 1;
        Color.fromHEX(this._color, style.color);
        this._color.a = Math.round(this._flash * style.alpha * scale * 255);
        g.fillColor = this._color;
        g.rect(-this._width / 2, -this._height / 2, this._width, this._height);
        g.fill();
        // Reduce motion keeps only the faint glow.
        const bolt = this._lightning.bolt;
        if (this._reduceMotion || bolt.length < 4) return;
        this._color.a = Math.round(this._flash * 255);
        g.strokeColor = this._color;
        g.lineWidth = 4;
        g.moveTo(bolt[0], bolt[1]);
        for (let i = 2; i < bolt.length; i += 2) g.lineTo(bolt[i], bolt[i + 1]);
        g.stroke();
    }
}
