(function () {
    'use strict';

    function getFrameSize(width, height) {
        return { width: width, height: height };
    }

    // iOS 26 blurs the strip right below the status bar when no address bar is shown.
    const IPHONE_TOP_BLUR = 50;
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
    // the blurred strip is added to the top, and height the viewport already lost is not subtracted again at the bottom.
    function adjustInsets(insets, env) {
        if (!env.isIPhone || env.width >= env.height) return insets;
        const screenHeight = Math.max(env.screenWidth, env.screenHeight);
        if (!env.standalone && env.height <= screenHeight - IPHONE_BAR_ALLOWANCE) return insets;
        const missing = Math.max(0, screenHeight - env.height);
        return {
            top: insets.top + IPHONE_TOP_BLUR,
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

    function installResponsiveFrame(engine, browserWindow) {
        applyFullBleedSwitch(browserWindow);
        function resize() {
            const size = readWindowSize(browserWindow);
            if (size.width <= 0 || size.height <= 0) return;
            applyFrameInsets(browserWindow, readFrameInsets(browserWindow));
            // SubFrame caches inline dimensions; CSS-only changes do not update the render buffer.
            engine.view.setFrameSize(size.width, size.height);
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
        module.exports = { getFrameSize, readSafeInsets, adjustInsets, readFrameInsets, applyFullBleedSwitch, readWindowSize, installResponsiveFrame };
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
