export const STATE = {
    flow: { inFlow: false, level: 0, startedAt: null, distractionAttempts: 0 },
    domainStats: {},
    dailyUsage: {},
    sessions: [],
    notes: [],
    activeTabId: null,
    activeDomain: null,
    lastActivityAt: Date.now(),
    lastTickAt: Date.now(),
    tabStats: {},
    settings: {
        groqApiKey: '',
        switchAlertThreshold: 3
    },
    switchCount: 0,
    tabContentCache: {},
    lastTabId: null,
    recentSwitches: [],
    tabSwitchHistory: []
};

export async function loadState() {
    const data = await chrome.storage.local.get(['domainStats', 'sessions', 'notes', 'dailyUsage', 'switchCount']);
    if (data.domainStats) STATE.domainStats = data.domainStats;
    if (data.dailyUsage) STATE.dailyUsage = data.dailyUsage;
    if (data.sessions) STATE.sessions = data.sessions;
    if (data.notes) STATE.notes = data.notes;
    if (data.switchCount) STATE.switchCount = data.switchCount;
}

export function saveState() {
    chrome.storage.local.set({
        domainStats: STATE.domainStats,
        dailyUsage: STATE.dailyUsage,
        sessions: STATE.sessions,
        notes: STATE.notes,
        switchCount: STATE.switchCount
    });
}
