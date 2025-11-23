import { STATE, saveState } from './state.js';

export function updateBadge() {
    if (STATE.flow.inFlow) {
        const elapsedMinutes = Math.floor((Date.now() - STATE.flow.startedAt) / 60000);
        chrome.action.setBadgeText({ text: `${elapsedMinutes}m` });
        chrome.action.setBadgeBackgroundColor({ color: '#4CAF50' });
    } else {
        chrome.action.setBadgeText({ text: '' });
    }
}

export function blockTab(tabId) {
    STATE.flow.distractionAttempts++;
    chrome.tabs.get(tabId, (tab) => {
        if (chrome.runtime.lastError) return;
        chrome.tabs.update(tabId, {
            url: chrome.runtime.getURL(`blocked.html?url=${encodeURIComponent(tab.url)}`)
        });
    });
}

export function checkBlocking(tab) {
    if (!STATE.flow.inFlow || !STATE.activeDomain) {
        console.log('🔔 CheckBlocking skipped: Not in flow or no domain'); // DEBUG
        return;
    }
    if (tab.url.startsWith('chrome://') || tab.url.startsWith('chrome-extension://')) return;

    const domain = STATE.activeDomain;
    const domainData = STATE.domainStats[domain];

    // Check if domain is classified as distraction
    const isDistraction = domainData && (domainData.type === 'distraction' || domainData.category === 'distraction');

    if (!isDistraction) {
        console.log(`🔔 CheckBlocking: ${domain} is not a distraction`); // DEBUG
        return;
    }

    console.log(`🔔 CheckBlocking: ${domain} IS a distraction! Flow level: ${STATE.flow.level}`); // DEBUG

    // Level 1 (Gentle): Show notification only
    if (STATE.flow.level === 1) {
        chrome.notifications.create({
            type: 'basic',
            iconUrl: 'icons/icon48.png',
            title: '⚠️ Distraction Detected',
            message: `You're visiting ${domain}. Stay focused on your flow!`,
            priority: 2
        });
        console.log(`🔔 Notification shown for distraction: ${domain}`); // DEBUG
    }

    // Level 2 (Serious): Block the site
    else if (STATE.flow.level === 2) {
        console.log(`🔔 Blocking tab for distraction: ${domain}`); // DEBUG
        blockTab(tab.id);
    }
}

export function startFlow(level) {
    STATE.flow.inFlow = true;
    STATE.flow.level = level;
    STATE.flow.startedAt = Date.now();
    STATE.flow.distractionAttempts = 0;
    updateBadge();
    console.log(`🔔 Flow Started: Level ${level}`); // DEBUG
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
        if (tabs[0]) checkBlocking(tabs[0]);
    });
    // Notify content scripts
    chrome.tabs.query({}, (tabs) => {
        tabs.forEach(tab => chrome.tabs.sendMessage(tab.id, { type: 'flow_status_changed', inFlow: true, level: level }).catch(() => { }));
    });
}

export function stopFlow() {
    if (!STATE.flow.inFlow) return;

    STATE.sessions.push({
        startedAt: STATE.flow.startedAt,
        endedAt: Date.now(),
        durationMs: Date.now() - STATE.flow.startedAt,
        level: STATE.flow.level,
        distractionAttempts: STATE.flow.distractionAttempts
    });

    STATE.flow.inFlow = false;
    STATE.flow.level = 0;
    STATE.flow.startedAt = null;
    updateBadge();
    console.log('🔔 Flow Stopped'); // DEBUG
    saveState();
    // Notify content scripts
    chrome.tabs.query({}, (tabs) => {
        tabs.forEach(tab => chrome.tabs.sendMessage(tab.id, { type: 'flow_status_changed', inFlow: false, level: 0 }).catch(() => { }));
    });
}