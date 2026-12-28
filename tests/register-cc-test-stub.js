const Module = require('module');

class DummyComponent {}

class DummyNode {
  // 沒有這個時，先跑的測試若留下面板，後面換季會炸（結果隨測試順序變）
  setSiblingIndex(index) { this.siblingIndex = index; }
  constructor(name = 'StubNode') {
    this.name = name;
    this.children = [];
    this.parent = null;
    this.active = true;
    this.layer = 0;
    this.scene = null;
    this._components = new Map();
    this._events = new Map();
  }

  addComponent(ComponentCtor) {
    const instance = new ComponentCtor();
    instance.node = this;
    this._components.set(ComponentCtor, instance);
    return instance;
  }

  getComponent(ComponentCtor) {
    return this._components.get(ComponentCtor) ?? null;
  }

  getChildByName(name) {
    return this.children.find((child) => child.name === name) ?? null;
  }

  getChildByPath(path) {
    const segments = String(path).split('/').filter(Boolean);
    let current = this;
    for (const segment of segments) {
      current = current?.children?.find((child) => child.name === segment) ?? null;
      if (!current) {
        return null;
      }
    }
    return current;
  }

  on(eventName, handler, target) {
    const list = this._events.get(eventName) ?? [];
    list.push({ handler, target });
    this._events.set(eventName, list);
  }

  off(eventName, handler, target) {
    const list = this._events.get(eventName) ?? [];
    this._events.set(
      eventName,
      list.filter((item) => item.handler !== handler || item.target !== target),
    );
  }

  emit(eventName, payload) {
    const list = this._events.get(eventName) ?? [];
    for (const item of list) {
      item.handler.call(item.target ?? this, payload);
    }
  }

  targetOff(target) {
    for (const [eventName, list] of this._events.entries()) {
      this._events.set(eventName, list.filter((item) => item.target !== target));
    }
  }
}
DummyNode.EventType = { NODE_DESTROYED: 'node-destroyed', SIZE_CHANGED: 'size-changed', ACTIVE_IN_HIERARCHY_CHANGED: 'active-in-hierarchy-changed', TOUCH_START: 'touch-start', TOUCH_END: 'touch-end', TOUCH_CANCEL: 'touch-cancel' };

class DummyAudioSource extends DummyComponent {
  constructor() {
    super();
    this.loop = false;
    this.volume = 1;
    this.clip = null;
  }

  play() {}
  stop() {}
  pause() {}
  playOneShot() {}
}

class DummyColor {
  constructor(r = 255, g = 255, b = 255, a = 255) {
    this.r = r;
    this.g = g;
    this.b = b;
    this.a = a;
  }
}

class DummyVec3 {
  constructor(x = 0, y = 0, z = 0) {
    this.x = x;
    this.y = y;
    this.z = z;
  }

  toString() {
    return `(${this.x}, ${this.y}, ${this.z})`;
  }
}

DummyVec3.ZERO = new DummyVec3(0, 0, 0);

function createChainableTween() {
  return {
    to() { return this; },
    by() { return this; },
    delay() { return this; },
    call(callback) { if (typeof callback === 'function') callback(); return this; },
    union() { return this; },
    repeat() { return this; },
    start() { return this; },
    stop() { return this; },
  };
}

function createClassDecoratorPassthrough() {
  return (...args) => {
    if (args.length === 1 && typeof args[0] === 'function' && args[0].prototype instanceof DummyComponent) {
      return args[0];
    }
    return (target) => target;
  };
}

function createPropertyDecoratorPassthrough() {
  // 屬性裝飾器必須回傳 undefined：回傳物件會被當成 descriptor，欄位變唯讀（例如 SolidBackground._color）
  // 支援 @property 與 @property(Type) 兩種寫法
  return (...args) => (args.length >= 2 && typeof args[1] === 'string' ? undefined : () => undefined);
}

function createFactoryDecoratorPassthrough() {
  return () => (target) => target;
}

function createDummyClass(name) {
  return class {
    constructor(...args) {
      this.__name = name;
      this.__args = args;
      this.node = null;
    }
  };
}

const RESOURCES_ROOT = require('path').resolve(__dirname, '..', 'assets', 'resources');

function loadTestResourceJson(resourcePath) {
  if (typeof resourcePath !== 'string') {
    return null;
  }
  const fs = require('fs');
  const filePath = require('path').join(RESOURCES_ROOT, `${resourcePath}.json`);
  if (!filePath.startsWith(RESOURCES_ROOT) || !fs.existsSync(filePath)) {
    return null;
  }
  return {
    json: JSON.parse(fs.readFileSync(filePath, 'utf8')),
    addRef() { return this; },
    decRef() { return this; },
  };
}

const baseCcStub = {
  _decorator: {
    ccclass: createClassDecoratorPassthrough(),
    property: createPropertyDecoratorPassthrough(),
    executeInEditMode: createClassDecoratorPassthrough(),
    requireComponent: createFactoryDecoratorPassthrough(),
    menu: createFactoryDecoratorPassthrough(),
    help: createFactoryDecoratorPassthrough(),
    disallowMultiple: createFactoryDecoratorPassthrough(),
  },
  Node: DummyNode,
  Component: DummyComponent,
  AudioClip: class {},
  AudioSource: DummyAudioSource,
  Color: DummyColor,
  Vec3: DummyVec3,
  Vec4: class { constructor(x = 0, y = 0, z = 0, w = 0) { this.x = x; this.y = y; this.z = z; this.w = w; } },
  Rect: class { constructor(x = 0, y = 0, width = 0, height = 0) { this.x = x; this.y = y; this.width = width; this.height = height; } },
  UITransform: class extends DummyComponent { constructor() { super(); this.width = 0; this.height = 0; } setContentSize(w, h) { this.width = w; this.height = h; } },
  Widget: class extends DummyComponent { static AlignMode = { ONCE: 0, ALWAYS: 1, ON_WINDOW_RESIZE: 2 }; },
  Button: class extends DummyComponent {},
  Label: class extends DummyComponent { static Overflow = { NONE: 0, CLAMP: 1, SHRINK: 2, RESIZE_HEIGHT: 3 }; static HorizontalAlign = { LEFT: 0, CENTER: 1, RIGHT: 2 }; static VerticalAlign = { TOP: 0, CENTER: 1, BOTTOM: 2 }; constructor() { super(); this.string = ''; } },
  Sprite: class extends DummyComponent { static SizeMode = { CUSTOM: 0, TRIMMED: 1, RAW: 2 }; static Type = { SIMPLE: 0, SLICED: 1, TILED: 2, FILLED: 3 }; },
  SpriteFrame: class {},
  Prefab: class {},
  Font: class {},
  JsonAsset: class { constructor(json = null) { this.json = json; } },
  ImageAsset: class {},
  Texture2D: class {},
  Camera: class extends DummyComponent {},
  UIOpacity: class extends DummyComponent {},
  Graphics: class extends DummyComponent {
    rect() {} fill() {} stroke() {} clear() {} roundRect() {} circle() {} ellipse() {} arc() {}
    moveTo() {} lineTo() {} close() {} quadraticCurveTo() {} bezierCurveTo() {}
  },
  Layers: { Enum: { DEFAULT: 0, UI_2D: 25 } },
  BlockInputEvents: class extends DummyComponent {},
  Animation: class extends DummyComponent {},
  MeshRenderer: class extends DummyComponent {},
  ParticleSystem: class extends DummyComponent {},
  EffectAsset: class {},
  Material: class {},
  Tween: class { static stopAllByTarget() {} },
  Input: { EventType: { TOUCH_START: 'touch-start', TOUCH_MOVE: 'touch-move', TOUCH_END: 'touch-end' } },
  input: { on() {}, off() {} },
  tween: () => createChainableTween(),
  instantiate: (prefab) => prefab instanceof DummyNode ? prefab : new DummyNode('InstantiatedNode'),
  NodePool: class {
    constructor() { this._pool = []; }
    put(node) { this._pool.push(node); }
    get() { return this._pool.pop() ?? null; }
    clear() { this._pool.length = 0; }
    size() { return this._pool.length; }
  },
  assetManager: { releaseAsset() {}, loadAny(...args) { args.reverse().find((a) => typeof a === 'function')?.(null, null); } },
  AssetManager: class {},
  Asset: class {},
  resources: {
    // 若 assets/resources/<path>.json 存在，就以 JsonAsset 回傳真實資料（例如戰法表），
    // 讓依賴 resources.load 的邏輯在測試中拿到與 runtime 相同的資料；其餘資產仍回傳 null。
    getDirWithPath(dirPath) {
      const fs = require('fs');
      const dir = require('path').join(RESOURCES_ROOT, String(dirPath));
      if (!dir.startsWith(RESOURCES_ROOT) || !fs.existsSync(dir)) return [];
      return fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort().map((f) => ({ path: `${dirPath}/${f.slice(0, -5)}` }));
    },
    load(_path, _typeOrCb, cb) {
      // 支援 load(path, cb) 與 load(path, Type, cb) 兩種簽章；Type 本身也是 function，不能當成 callback
      const callback = typeof cb === 'function' ? cb : (typeof _typeOrCb === 'function' ? _typeOrCb : undefined);
      // 陣列路徑（同引擎）：依序回傳陣列，名稱為檔名
      if (Array.isArray(_path)) {
        callback?.(null, _path.map((p) => Object.assign(loadTestResourceJson(p), { name: p.slice(p.lastIndexOf('/') + 1) })));
        return;
      }
      callback?.(null, loadTestResourceJson(_path));
    },
    // 目錄載入：讀 assets/resources/<dir> 下所有 .json，名稱為去副檔名的檔名（同 runtime JsonAsset.name，例如 T13.en）
    loadDir(dirPath, _typeOrCb, _progressOrCb, cb) {
      // 簽章 loadDir(dir, type, [onProgress], onComplete)：type 也是 function，不能當 callback
      const callback = typeof cb === 'function' ? cb : (typeof _progressOrCb === 'function' ? _progressOrCb : undefined);
      const fs = require('fs');
      const path = require('path');
      const dir = path.join(RESOURCES_ROOT, String(dirPath));
      const inRoot = dir.startsWith(RESOURCES_ROOT) && fs.existsSync(dir);
      const assets = inRoot
        ? fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort().map((f) => ({
          name: f.replace(/\.json$/, ''),
          json: JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')),
          addRef() { return this; },
          decRef() { return this; },
        }))
        : [];
      callback?.(null, assets);
    },
    release() {},
  },
  renderer: {},
  utils: {},
  primitives: {},
  // 沒有這組常數時，比較縮放策略的測試會變成 undefined 等於 undefined，永遠通過
  ResolutionPolicy: { EXACT_FIT: 0, NO_BORDER: 1, SHOW_ALL: 2, FIXED_HEIGHT: 3, FIXED_WIDTH: 4 },
  view: {
    getVisibleSize: () => ({ width: 1920, height: 1080 }),
    getFrameSize: () => ({ width: 1920, height: 1080 }),
    getDesignResolutionSize: () => ({ width: 1920, height: 1080 }),
    on() {},
    off() {},
  },
  sys: (() => {
    const storage = new Map();
    return {
      isBrowser: false,
      platform: 'TEST',
      NetworkType: {
        NONE: 'NONE',
        LAN: 'LAN',
      },
      getNetworkType() {
        return 'LAN';
      },
      localStorage: {
        getItem(key) { return storage.has(key) ? storage.get(key) : null; },
        setItem(key, value) { storage.set(key, String(value)); },
        removeItem(key) { storage.delete(key); },
        clear() { storage.clear(); },
      },
    };
  })(),
};

const ccStub = new Proxy(baseCcStub, {
  get(target, prop) {
    if (prop in target) {
      return target[prop];
    }

    if (typeof prop === 'string' && /^[A-Z]/.test(prop)) {
      const dummy = createDummyClass(prop);
      target[prop] = dummy;
      return dummy;
    }

    const noop = () => undefined;
    target[prop] = noop;
    return noop;
  },
});

const originalLoad = Module._load;
Module._load = function patchedLoad(request, parent, isMain) {
  if (request === 'cc/env') {
    return { DEV: false, EDITOR: false, PREVIEW: false };
  }
  if (request === 'cc') {
    return ccStub;
  }
  return originalLoad.call(this, request, parent, isMain);
};
// 第一年新流程開關：測試一律從「關」開始（隨包設定改成開也一樣），要測新流程的套件自己用 configureFirstYearFlow 打開
const loadBeforeFirstYearDefault = Module._load;
Module._load = function loadWithFirstYearDefault(request, parent, isMain) {
  const loaded = loadBeforeFirstYearDefault.call(this, request, parent, isMain);
  if (!/first-year-flow\.json$/.test(request)) return loaded;
  return { ...(loaded.default ?? loaded), firstYearRework: false };
};
