import { STATE } from './state.js';
import { getDomain } from './utils.js';
import { updateBadge, checkBlocking } from './flow.js';
import { checkAndClassifyDomain } from './classifier.js';
import { handleTabSwitch } from './tabs.js';

// Timer tick function (keeps metrics updated)
export function tick() {
    const now = Date.now();
    const delta = now - (STATE.lastTickAt || now);
    STATE.lastTickAt = now;

    const timeSinceActivity = now - (STATE.lastActivityAt || 0);
    // Only stop tracking after 2 minutes of inactivity (increased from 30s)
    if (timeSinceActivity > 3000) {
        console.log(`⏱️ Tick skipped - inactive for ${Math.round(timeSinceActivity / 1000)}s`);
        return;
    }

    if (STATE.activeDomain) {
        if (!STATE.domainStats[STATE.activeDomain]) {
            STATE.domainStats[STATE.activeDomain] = {
                totalTimeMs: 0,
                workTimeMs: 0,
                distractionTimeMs: 0,
                lastVisitedAt: now,
                type: 'unknown',
                category: 'unknown'
            };
        }

        const stats = STATE.domainStats[STATE.activeDomain];
        stats.totalTimeMs += delta;
        stats.lastVisitedAt = now;

        const today = new Date().toLocaleDateString();
        if (!STATE.dailyUsage[today]) STATE.dailyUsage[today] = {};
        if (!STATE.dailyUsage[today][STATE.activeDomain]) {
            STATE.dailyUsage[today][STATE.activeDomain] = {
                totalTimeMs: 0,
                workTimeMs: 0,
                distractionTimeMs: 0,
                type: stats.type,
                category: stats.category
            };
        }
        const dailyStats = STATE.dailyUsage[today][STATE.activeDomain];
        dailyStats.totalTimeMs += delta;
        dailyStats.type = stats.type;
        dailyStats.category = stats.category;

        if (STATE.flow.inFlow) {
            if (stats.type === 'work') {
                stats.workTimeMs += delta;
                dailyStats.workTimeMs += delta;
            } else if (stats.type === 'distraction') {
                stats.distractionTimeMs += delta;
                dailyStats.distractionTimeMs += delta;
            }
            updateBadge();
        }

        // Debug log every 10 seconds
        if (Math.floor(now / 10000) !== Math.floor((STATE.lastTickAt - delta) / 10000)) {
            console.log(`⏱️ Tracking ${STATE.activeDomain}: ${Math.round(stats.totalTimeMs / 1000)}s total`);
        }
    } else {
        console.log(`⏱️ Tick: No active domain`);
    }
}

// Consolidated, single handleTabChange function (replaces duplicate definitions)
export function handleTabChange(tab) {
    const previousTabId = STATE.activeTabId;

    // Update active tab and domain
    STATE.activeTabId = tab.id;
    STATE.activeDomain = getDomain(tab.url);
    STATE.lastActivityAt = Date.now();

    // Ensure tabStats entry exists
    if (!STATE.tabStats[tab.id]) {
        STATE.tabStats[tab.id] = {
            activeTimeMs: 0,
            switches: 0,
            lastActiveAt: Date.now(),
            flowScore: 0
        };
    }

    // Handle switch tracking
    if (previousTabId && previousTabId !== tab.id) {
        STATE.tabStats[tab.id].switches++;
        try { handleTabSwitch(tab.id, previousTabId); } catch (e) { console.warn('handleTabSwitch error', e); }

        // Check if we should show summary notification for previous tab
        // Only show when in flow state (level 1 or 2)
        const SUMMARY_THRESHOLD_MS = (STATE.settings?.summaryThresholdSeconds || 2) * 1000; // Default 2 sec (for testing)
        const SUMMARY_COOLDOWN_MS = STATE.settings?.summaryPromptCooldown || 10000; // Default 10 sec (for testing)
        const now = Date.now();

        console.log(`📝 Summary check - inFlow: ${STATE.flow.inFlow}, level: ${STATE.flow.level}`); // DEBUG

        // Only trigger summary notification if in flow state
        if (STATE.flow.inFlow && (STATE.flow.level === 1 || STATE.flow.level === 2)) {
            if (STATE.tabStats[previousTabId]) {
                const timeOnPreviousTab = now - STATE.tabStats[previousTabId].lastActiveAt;
                const lastSummaryPrompt = STATE.lastSummaryPromptAt || 0;
                const cooldownExpired = (now - lastSummaryPrompt) > SUMMARY_COOLDOWN_MS;

                console.log(`📝 Summary check - previousTabId: ${previousTabId}, timeOnTab: ${timeOnPreviousTab}ms, threshold: ${SUMMARY_THRESHOLD_MS}ms`); // DEBUG

                // Get previous tab info
                chrome.tabs.get(previousTabId, (prevTab) => {
                    if (chrome.runtime.lastError || !prevTab) {
                        console.log(`📝 Summary check - couldn't get prev tab:`, chrome.runtime.lastError);
                        return;
                    }

                    const prevDomain = getDomain(prevTab.url);
                    const prevDomainStats = STATE.domainStats[prevDomain];

                    // Use existing LLM classification - only summarize work sites
                    const isWorkSite = prevDomainStats && prevDomainStats.type === 'work';

                    console.log(`📝 Summary check - prevDomain: ${prevDomain}, hasCache: ${!!STATE.tabContentCache[previousTabId]}, domainTime: ${prevDomainStats?.totalTimeMs}ms, type: ${prevDomainStats?.type}, isWorkSite: ${isWorkSite}`); // DEBUG

                    // Show summary notification if:
                    // 1. User is in flow state (checked above)
                    // 2. Previous tab had content cached (means we can summarize it)
                    // 3. User spent enough time on previous tab's domain
                    // 4. Cooldown period has passed
                    // 5. Previous tab wasn't a chrome:// or extension page
                    // 6. Site is work-related (not entertainment/distraction)
                    if (STATE.tabContentCache[previousTabId] &&
                        prevDomainStats && prevDomainStats.totalTimeMs >= SUMMARY_THRESHOLD_MS &&
                        cooldownExpired &&
                        prevDomain && !prevDomain.startsWith('chrome') && !prevDomain.startsWith('extension') &&
                        isWorkSite) {

                        console.log(`📝 Generating summary notification for ${prevDomain}`); // DEBUG

                        // Generate summary directly (tracker.js runs in background context)
                        const content = STATE.tabContentCache[previousTabId].content;
                        const truncated = content.length > 2000 ? content.substring(0, 2000) + '...' : content;

                        // Generate summary using Groq API
                        (async () => {
                            try {
                                if (!STATE.settings.groqApiKey) {
                                    chrome.notifications.create({
                                        type: 'basic',
                                        iconUrl: 'icons/icon48.png',
                                        title: `📝 Summary of ${prevDomain}`,
                                        message: 'Please configure your Groq API key in extension settings.',
                                        priority: 1
                                    });
                                    return;
                                }

                                const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
                                    method: 'POST',
                                    headers: {
                                        'Authorization': `Bearer ${STATE.settings.groqApiKey}`,
                                        'Content-Type': 'application/json'
                                    },
                                    body: JSON.stringify({
                                        model: 'llama-3.1-8b-instant',
                                        messages: [{
                                            role: 'user',
                                            content: `Summarize in 2 clear sentences (max 160 chars). No preamble, just the summary:\n\n${truncated}`
                                        }],
                                        temperature: 0.3,
                                        max_tokens: 120
                                    })
                                });

                                if (!response.ok) {
                                    console.error('📝 Groq API error:', response.status);
                                    return;
                                }

                                const data = await response.json();
                                const summary = data.choices[0]?.message?.content?.trim() || 'Could not generate summary';

                                // Show notification with summary
                                chrome.notifications.create({
                                    type: 'basic',
                                    iconUrl: 'icons/icon48.png',
                                    title: `📝 ${prevDomain}`,
                                    message: summary,
                                    priority: 1
                                });

                                STATE.lastSummaryPromptAt = now;
                                console.log(`📝 ✅ Summary notification created: ${summary}`);
                            } catch (error) {
                                console.error('📝 Summary generation error:', error);
                            }
                        })();
                    } else {
                        console.log(`📝 Summary conditions not met - hasCache: ${!!STATE.tabContentCache[previousTabId]}, hasStats: ${!!prevDomainStats}, timeOk: ${prevDomainStats && prevDomainStats.totalTimeMs >= SUMMARY_THRESHOLD_MS}, cooldownOk: ${cooldownExpired}`);
                    }
                });
            } else {
                console.log(`📝 No tab stats for previousTabId: ${previousTabId}`);
            }
        } else {
            console.log(`📝 Summary notification skipped - not in flow or wrong level`);
        }


        // Tab Switch Alert Logic (notify if switching rapidly while in flow)
        if (STATE.flow.inFlow && (Number(STATE.flow.level) === 1 || Number(STATE.flow.level) === 2)) {
            const now = Date.now();
            STATE.tabSwitchHistory = STATE.tabSwitchHistory || [];
            STATE.tabSwitchHistory.push(now);

            // Keep only switches in the last window
            const WINDOW_SIZE = 10000; // 10 seconds
            STATE.tabSwitchHistory = STATE.tabSwitchHistory.filter(time => now - time < WINDOW_SIZE);

            const THRESHOLD = 5;
            if (STATE.tabSwitchHistory.length >= THRESHOLD) {
                const lastAlert = STATE.lastSwitchAlert || 0;
                if (now - lastAlert > 10000) { // 10s cooldown
                    chrome.notifications.create({
                        type: 'basic',
                        iconUrl: 'icons/icon48.png',
                        title: 'Flow State Alert',
                        message: 'You are switching tabs frequently. Stay focused!',
                        priority: 2
                    });
                    STATE.lastSwitchAlert = now;
                    STATE.tabSwitchHistory = [];
                }
            }
        }
    }

    STATE.tabStats[tab.id].lastActiveAt = Date.now();

    // If we have a domain, ensure classification and re-check blocking after classification
    if (STATE.activeDomain) {
        console.log(`🔔 Tab Change: Domain=${STATE.activeDomain}, Flow=${STATE.flow.inFlow ? 'Yes (L' + STATE.flow.level + ')' : 'No'}`);
        checkAndClassifyDomain(STATE.activeDomain).then(() => {
            chrome.tabs.get(tab.id, (currentTab) => {
                if (!chrome.runtime.lastError && currentTab) {
                    checkBlocking(currentTab);
                }
            });
        }).catch(err => {
            console.error('checkAndClassifyDomain error', err);
            // still attempt blocking check
            try { checkBlocking(tab); } catch (_) { }
        });
    } else {
        // No domain parsed (e.g., new tab), still run blocking logic if needed
        try { checkBlocking(tab); } catch (_) { }
    }
}
