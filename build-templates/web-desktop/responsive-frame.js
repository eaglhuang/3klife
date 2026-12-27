(function () {
    'use strict';

    function getFrameSize(width, height) {
        return { width: width, height: height };
    }

    // iOS 26 blurs the strip right below the status bar when no address bar is shown. Its height is not measured: 50 is an estimate.
    const IPHONE_TOP_BLUR = 50;
    // 大廳本頁用的值（背景照樣鋪到頂）：資訊列頂約 47＋18＋版面 6＝71 點。
    // 實機看過後改這一行：50＝退回與其他頁相同；0＝畫布貼安全區（資訊列約 53 點）。
    const LOBBY_TOP_BLUR = 18;
    // Taller than this means Safari is not showing its address bar (home-screen launch or collapsed bar).
    const IPHONE_BAR_ALLOWANCE = 140;

    // Safe-area insets in CSS pixels, as reported by the browser (style.css copies env() into --raw-sai-*).
    function readSafeInsets(browserWindow) {
        const doc = browserWindow.document;
        const style = doc && browserWindow.getComputedStyle ? browserWindow.getComputedStyle(doc.documentElement) : null;
        function read(side) {
            return style ? Math.max(0, parseFloat(style.getPropertyValue('--raw-sai-' + side)) || 0) : 0;
        }
        return { top: read('top'), right: read('right'), bottom: read('bottom'), left: read('left') };
    }

    // Insets actually used for the game. On a portrait iPhone without an address bar:
    // the blurred strip is added to the top (less for the lobby), and height the viewport already lost is not subtracted again at the bottom.
    function adjustInsets(insets, env) {
        if (!env.isIPhone || env.width >= env.height) return insets;
        const screenHeight = Math.max(env.screenWidth, env.screenHeight);
        if (!env.standalone && env.height <= screenHeight - IPHONE_BAR_ALLOWANCE) return insets;
        const missing = Math.max(0, screenHeight - env.height);
        return {
            top: insets.top + (env.lobby ? LOBBY_TOP_BLUR : IPHONE_TOP_BLUR),
            right: insets.right,
            bottom: Math.max(0, insets.bottom - missing),
            left: insets.left,
        };
    }

    function readViewport(browserWindow) {
        const viewport = browserWindow.visualViewport;
        return viewport && viewport.width > 0 && viewport.height > 0
            ? { width: viewport.width, height: viewport.height }
            : { width: browserWindow.innerWidth, height: browserWindow.innerHeight };
    }

    function readFrameInsets(browserWindow) {
        const size = readViewport(browserWindow);
        const nav = browserWindow.navigator || {};
        const screen = browserWindow.screen || {};
        return adjustInsets(readSafeInsets(browserWindow), {
            isIPhone: /iPhone/.test(nav.userAgent || ''),
            standalone: nav.standalone === true,
            width: size.width,
            height: size.height,
            screenWidth: screen.width || 0,
            screenHeight: screen.height || 0,
            lobby: browserWindow.__hallLobby === true,
        });
    }

    // Keeps #GameDiv (style.css) on the same insets as the size given to the engine.
    function applyFrameInsets(browserWindow, insets) {
        const root = browserWindow.document && browserWindow.document.documentElement;
        if (!root || !root.style || !root.style.setProperty) return;
        // 左右也要寫：位置（CSS）與引擎寬度必須同一個來源，外頭殘留的舊值會讓畫布右移被切
        root.style.setProperty('--sai-left', insets.left + 'px');
        root.style.setProperty('--sai-right', insets.right + 'px');
        root.style.setProperty('--sai-top', insets.top + 'px');
        root.style.setProperty('--sai-bottom', insets.bottom + 'px');
    }

    // 本機或區網網址（開發、驗收用的伺服器）；公開版網域一律不算。
    function isDevHost(hostname) {
        return /^(localhost|127\.0\.0\.1|\[::1\]|10(\.\d+){3}|192\.168(\.\d+){2}|172\.(1[6-9]|2\d|3[01])(\.\d+){2})$/.test(hostname || '');
    }

    // 橫拿背景鋪滿的開關（style.css 的 html.full-bleed）。預設關；本機或區網網址加 ?fullbleed=1 打開，公開版忽略。
    function applyFullBleedSwitch(browserWindow) {
        const root = browserWindow.document && browserWindow.document.documentElement;
        const search = (browserWindow.location && browserWindow.location.search) || '';
        if (!isDevHost(browserWindow.location && browserWindow.location.hostname)) return;
        if (root && root.classList && /[?&]fullbleed=1(&|$)/.test(search)) root.classList.add('full-bleed');
    }

    function isFullBleed(browserWindow) {
        const root = browserWindow.document && browserWindow.document.documentElement;
        return !!(root && root.classList && root.classList.contains('full-bleed'));
    }

    function readWindowSize(browserWindow) {
        const source = readViewport(browserWindow);
        const insets = readFrameInsets(browserWindow);
        const width = isFullBleed(browserWindow) ? source.width : source.width - insets.left - insets.right;
        return getFrameSize(width, source.height - insets.top - insets.bottom);
    }

    // 直拿大廳：畫布（#GameDiv）維持內縮，上下安全區由外殼把同一張背景圖接出去。
    // 只畫在畫布後面的網頁層：畫布大小、版面、觸控座標完全不變，其他畫面不受影響。
    const BLEED_SEASONS = ['spring', 'summer', 'autumn', 'winter'];
    const BLEED_ID = 'hall-bleed';

    // 只備上下兩條窄圖（背景圖最上 17%、最下 8%），每次只載當季這兩條；解開約 0.5MB。
    const BLEED_PARTS = { top: 0.17, bottom: 0.08 };

    // 頁面座標（CSS px）：每條窄圖擺兩份，一份貼在背景圖原位，一份往外鏡射接出去
    function hallBleedBoxes(state, viewport, insets) {
        const frameW = viewport.width - insets.left - insets.right;
        const frameH = viewport.height - insets.top - insets.bottom;
        const left = insets.left + state.rect.left * frameW;
        const top = insets.top + state.rect.top * frameH;
        const width = state.rect.width * frameW;
        const height = state.rect.height * frameH;
        const head = BLEED_PARTS.top * height;
        const foot = BLEED_PARTS.bottom * height;
        const at = function (part, y, h, flip) { return { part: part, left: left, top: y, width: width, height: h, flip: flip }; };
        return [
            at('top', top, head, false), at('top', top - head, head, true),
            at('bottom', top + height - foot, foot, false), at('bottom', top + height, foot, true),
        ];
    }

    function releaseBleed(root) {
        if (!root) return;
        // 清掉 src 再移除，讓瀏覽器可以放掉解開的圖
        Array.prototype.slice.call(root.children).forEach(function (child) {
            if (child.removeAttribute) child.removeAttribute('src');
        });
        root.remove();
    }

    function renderHallBleed(browserWindow, state) {
        const doc = browserWindow.document;
        if (!doc || !doc.getElementById || !doc.body) return;
        let root = doc.getElementById(BLEED_ID);
        const size = readViewport(browserWindow);
        const portrait = size.height > size.width;
        if (!state || !portrait || BLEED_SEASONS.indexOf(state.season) < 0) {
            releaseBleed(root);
            return;
        }
        const dir = state.dir || 'hall-bleed/';
        const key = dir + state.season;
        if (root && root.getAttribute('data-season') !== key) {
            releaseBleed(root);
            root = null;
        }
        const boxes = hallBleedBoxes(state, size, readFrameInsets(browserWindow));
        if (!root) {
            root = doc.createElement('div');
            root.id = BLEED_ID;
            root.setAttribute('data-season', key);
            root.setAttribute('aria-hidden', 'true');
            root.style.cssText = 'position:fixed;left:0;top:0;right:0;bottom:0;overflow:hidden;pointer-events:none';
            boxes.forEach(function (box) {
                const img = doc.createElement('img');
                img.alt = '';
                img.src = dir + state.season + '-' + box.part + '.jpg';
                root.appendChild(img);
            });
            root.appendChild(doc.createElement('div'));
            doc.body.insertBefore(root, doc.body.firstChild);
        }
        boxes.forEach(function (box, i) {
            root.children[i].style.cssText = 'position:absolute;max-width:none;left:' + box.left + 'px;top:' + box.top + 'px;width:' + box.width
                + 'px;height:' + box.height + 'px' + (box.flip ? ';transform:scaleY(-1)' : '');
        });
        root.children[boxes.length].style.cssText = 'position:absolute;left:0;top:0;right:0;bottom:0;background:rgba(10,14,40,' + Math.min(1, state.shade) + ')';
    }

    function installResponsiveFrame(engine, browserWindow) {
        applyFullBleedSwitch(browserWindow);
        let bleed = null;
        browserWindow.__uiFrame = {
            setHallBleed: function (state) { bleed = state; renderHallBleed(browserWindow, bleed); },
            // 進出大廳場景時呼叫（蓋在載入畫面下）；開關面板不動畫布，避免跳動
            setLobbyFrame: function (on) {
                if ((browserWindow.__hallLobby === true) === !!on) return;
                browserWindow.__hallLobby = !!on;
                resize();
            },
        };
        function resize() {
            const size = readWindowSize(browserWindow);
            if (size.width <= 0 || size.height <= 0) return;
            applyFrameInsets(browserWindow, readFrameInsets(browserWindow));
            // SubFrame caches inline dimensions; CSS-only changes do not update the render buffer.
            engine.view.setFrameSize(size.width, size.height);
            renderHallBleed(browserWindow, bleed);
        }
        browserWindow.addEventListener('resize', resize);
        // 轉向後部分瀏覽器（含手機模擬）的 visualViewport 要晚一拍才更新：事件後再讀一次，避免留在轉向前的尺寸
        const onOrientation = function () { resize(); if (browserWindow.setTimeout) browserWindow.setTimeout(resize, 300); };
        browserWindow.addEventListener('orientationchange', onOrientation);
        const viewport = browserWindow.visualViewport;
        if (viewport && viewport.addEventListener) viewport.addEventListener('resize', resize);
        resize();
        // Home-screen launches can report the insets late without firing resize.
        if (browserWindow.setTimeout) browserWindow.setTimeout(resize, 500);
        return function dispose() {
            browserWindow.removeEventListener('resize', resize);
            browserWindow.removeEventListener('orientationchange', onOrientation);
            if (viewport && viewport.removeEventListener) viewport.removeEventListener('resize', resize);
        };
    }

    if (typeof module !== 'undefined' && module.exports) {
        module.exports = { hallBleedBoxes, renderHallBleed, getFrameSize, readSafeInsets, adjustInsets, readFrameInsets, applyFullBleedSwitch, readWindowSize, installResponsiveFrame };
    } else {
        applyFullBleedSwitch(window); // 引擎起來前就定好外框，畫面不會先縮後放
        // Import the shared engine module; window.cc is absent in release builds.
        System.import('cc').then(function (engine) {
            engine.game.on(engine.Game.EVENT_GAME_INITED, function () {
                installResponsiveFrame(engine, window);
            });
        }).catch(function (error) {
            console.error('[web-shell] Unable to install responsive frame', error);
        });
    }
}());
