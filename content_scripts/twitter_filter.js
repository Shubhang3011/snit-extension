// content_scripts/reddit_filter.js
(function () {
    'use strict';

    const BATCH_SIZE = 6;
    const DEBOUNCE_MS = 1000;
    const ITEM_SELECTOR = 'div[data-testid="post-container"], .Post, .thing';
    let active = false;
    let processed = new Set();
    let debounce = null;
    let observer = null;

    async function isGentleFlow() {
        try {
            const res = await chrome.runtime.sendMessage({ type: 'get_flow_status' });
            return !!(res && res.inFlow && res.level === 1);
        } catch (e) {
            console.error('get_flow_status error', e);
            return false;
        }
    }

    function extractItem(el) {
        try {
            const titleEl = el.querySelector('h3') || el.querySelector('a[data-click-id="body"]') || el;
            const text = titleEl.innerText ? titleEl.innerText.trim() : '';
            let id = el.getAttribute('data-testid') || el.id || el.getAttribute('data-fullname');
            if (!id) id = hashString(text).slice(0, 16);
            return { id, text, element: el };
        } catch (err) {
            return null;
        }
    }

    function hashString(s) {
        let h = 2166136261 >>> 0;
        for (let i = 0; i < s.length; i++) {
            h ^= s.charCodeAt(i);
            h = Math.imul(h, 16777619) >>> 0;
        }
        return h.toString(16);
    }

    function collectNewItems() {
        const nodes = Array.from(document.querySelectorAll(ITEM_SELECTOR));
        const items = [];
        nodes.forEach(n => {
            const data = extractItem(n);
            if (data && !processed.has(data.id)) {
                items.push(data);
                processed.add(data.id);
            }
        });
        return items;
    }

    function hideElement(el) {
        if (!el) return;
        el.dataset.flowBlocked = '1';
        el.style.display = 'none';
    }
    function showElement(el) {
        if (!el) return;
        delete el.dataset.flowBlocked;
        el.style.display = '';
    }

    async function classifyBatch(items) {
        if (!items.length) return;
        const payload = items.map(i => ({ id: i.id, text: i.text }));
        try {
            const response = await chrome.runtime.sendMessage({
                type: 'classify_feed',
                site: 'reddit',
                items: payload
            });
            if (!response || !Array.isArray(response)) {
                items.forEach(i => showElement(i.element));
                return;
            }
            const blocked = new Set(response.filter(r => r.action === 'BLOCK').map(r => r.id));
            items.forEach(i => {
                if (blocked.has(i.id)) hideElement(i.element);
                else showElement(i.element);
            });
        } catch (err) {
            console.error('classifyBatch error', err);
            items.forEach(i => showElement(i.element));
        }
    }

    async function processNow() {
        const items = collectNewItems();
        if (!items.length) return;
        for (let i = 0; i < items.length; i += BATCH_SIZE) {
            const batch = items.slice(i, i + BATCH_SIZE);
            await classifyBatch(batch);
        }
    }

    function scheduleProcess() {
        if (debounce) clearTimeout(debounce);
        debounce = setTimeout(() => processNow(), DEBOUNCE_MS);
    }

    async function startFiltering() {
        if (active) return;
        active = true;
        processed.clear();
        observer = new MutationObserver(() => scheduleProcess());
        observer.observe(document.body, { childList: true, subtree: true });
        setTimeout(scheduleProcess, 600);
        setInterval(scheduleProcess, 5000);
        console.log('Reddit Flow Filter started');
    }

    function stopFiltering() {
        if (!active) return;
        active = false;
        processed.clear();
        if (observer) observer.disconnect();
        document.querySelectorAll('[data-flow-blocked]').forEach(el => showElement(el));
        console.log('Reddit Flow Filter stopped');
    }

    chrome.runtime.onMessage.addListener((message) => {
        if (message?.type === 'flow_status_changed') {
            if (message.inFlow && message.level === 1) startFiltering();
            else stopFiltering();
        }
    });

    (async function init() {
        if (!location.hostname.includes('reddit.com')) return;
        const gentle = await isGentleFlow();
        if (gentle) startFiltering();
        window.addEventListener('popstate', () => scheduleProcess());
        document.addEventListener('readystatechange', () => scheduleProcess());
    })();

})();
