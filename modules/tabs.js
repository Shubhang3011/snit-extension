import { STATE } from './state.js';
import { getDomain } from './utils.js';

export function handleTabSwitch(newTabId, oldTabId) {
    if (!oldTabId || oldTabId === newTabId) return;

    const now = Date.now();
    if (!STATE.recentSwitches) STATE.recentSwitches = [];

    // Add current switch timestamp
    STATE.recentSwitches.push(now);

    // Keep only switches within the last 10 seconds
    STATE.recentSwitches = STATE.recentSwitches.filter(time => now - time < 10000);

    console.log(`🔄 Tab switch! Recent count (10s): ${STATE.recentSwitches.length}`);

    // Trigger if threshold reached (e.g., 3 switches in 10s)
    // Trigger if threshold reached (e.g., 3 switches in 10s)
    // Logic moved to tracker.js to respect Flow State
    if (STATE.recentSwitches.length >= STATE.settings.switchAlertThreshold) {
        console.log('🔔 Frequent tab switching detected (logged only)!');
        // Reset to avoid spamming immediately after
        STATE.recentSwitches = [];
    }
}

export async function groupTabsByContext() {
    const tabs = await chrome.tabs.query({ currentWindow: true });
    const groups = { work: [], distraction: [] };

    for (const tab of tabs) {
        if (tab.pinned) continue;
        const domain = getDomain(tab.url);
        const stats = STATE.domainStats[domain];

        if (stats && stats.type === 'work') {
            groups.work.push(tab.id);
        } else if (stats && stats.type === 'distraction') {
            groups.distraction.push(tab.id);
        }
    }

    if (groups.work.length > 0) {
        const groupId = await chrome.tabs.group({ tabIds: groups.work });
        await chrome.tabGroups.update(groupId, { title: 'Work 💼', color: 'blue' });
    }

    if (groups.distraction.length > 0) {
        const groupId = await chrome.tabs.group({ tabIds: groups.distraction });
        await chrome.tabGroups.update(groupId, { title: 'Distraction 🚫', color: 'red' });
    }
}

export async function freezeBackgroundTabs() {
    const tabs = await chrome.tabs.query({ active: false, audible: false, pinned: false });
    let count = 0;
    for (const tab of tabs) {
        try {
            await chrome.tabs.discard(tab.id);
            count++;
        } catch (e) { }
    }
    return count;
}
