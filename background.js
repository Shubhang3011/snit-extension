import { STATE, loadState, saveState } from './modules/state.js';
import { tick, handleTabChange } from './modules/tracker.js';
import { startFlow, stopFlow } from './modules/flow.js';
import { groupTabsByContext, freezeBackgroundTabs } from './modules/tabs.js';
import { updateDomainType } from './modules/classifier.js';
import { shouldFilterForSite, classifyFeedItemsGroq, LLM_FILTER_SETTINGS } from './modules/llm_filter.js';
import { getDomain } from './modules/utils.js';

const TICK_INTERVAL_MS = 1000;

chrome.runtime.onInstalled.addListener(() => {
  loadState();
});

// Load state on startup
loadState();

// Timer
setInterval(tick, TICK_INTERVAL_MS);
chrome.alarms.create('save', { periodInMinutes: 1 });

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === 'save') saveState();
});

chrome.tabs.onActivated.addListener(async (activeInfo) => {
  const tab = await chrome.tabs.get(activeInfo.tabId);
  handleTabChange(tab);
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.status === 'complete' && tab.active) {
    handleTabChange(tab);
  }
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === 'activity_ping') {
    STATE.lastActivityAt = Date.now();
    if (sender.tab && sender.tab.active) {
      STATE.activeTabId = sender.tab.id;
      STATE.activeDomain = getDomain(sender.tab.url);
    }
  } else if (message.type === 'get_flow_status') {
    sendResponse({ inFlow: STATE.flow.inFlow, level: STATE.flow.level });
  } else if (message.type === 'classify_feed') {
    (async () => {
      try {
        const site = message.site || 'generic';
        const items = message.items || [];
        const decisions = await classifyFeedItemsGroq(site, items, LLM_FILTER_SETTINGS.profile);
        sendResponse(decisions || []);
      } catch (err) {
        console.error('classify_feed error', err);
        sendResponse([]);
      }
    })();
    return true;
  } else if (message.type === 'get_state') {
    sendResponse({ flow: STATE.flow });
  } else if (message.type === 'get_domain_stats') {
    sendResponse({ allTime: STATE.domainStats, daily: STATE.dailyUsage });
  } else if (message.type === 'get_sessions') {
    sendResponse({ sessions: STATE.sessions, notes: STATE.notes });
  } else if (message.type === 'start_flow') {
    startFlow(message.level);
    sendResponse({ success: true, flow: STATE.flow });
  } else if (message.type === 'stop_flow') {
    stopFlow();
    sendResponse({ success: true, flow: STATE.flow });
  } else if (message.type === 'update_domain_type') {
    updateDomainType(message.domain, message.category);
    sendResponse({ success: true });
  } else if (message.type === 'add_note') {
    STATE.notes.push({ text: message.text, at: Date.now() });
    saveState();
    sendResponse({ success: true });
  } else if (message.type === 'group_tabs') {
    groupTabsByContext().then(() => sendResponse({ success: true }));
    return true;
  } else if (message.type === 'freeze_tabs') {
    freezeBackgroundTabs().then((count) => sendResponse({ count }));
    return true;
  } else if (message.type === 'tab_content') {
    const tabId = sender.tab?.id;
    if (tabId && message.content) {
      const domain = getDomain(sender.tab.url);
      const category = STATE.domainStats[domain]?.category || 'unknown';
      STATE.tabContentCache[tabId] = {
        url: sender.tab.url,
        content: message.content,
        timestamp: Date.now(),
        category: category
      };
      console.log(`📄 Cached content for tab ${tabId} (${domain}): ${message.content.length} chars`);
    }
    sendResponse({ success: true });
  } else if (message.type === 'generate_summary_notification') {
    // Generate brief summary and show in system notification
    (async () => {
      try {
        const domain = message.domain;
        const content = message.content;

        if (!content) {
          sendResponse({ success: false, error: 'No content' });
          return;
        }

        // Check if we have Groq API key
        if (!STATE.settings.groqApiKey) {
          chrome.notifications.create({
            type: 'basic',
            iconUrl: 'icons/icon48.png',
            title: `📝 Summary of ${domain}`,
            message: 'Please configure your Groq API key in extension settings to enable summaries.',
            priority: 1
          });
          sendResponse({ success: false, error: 'No API key' });
          return;
        }

        // Call Groq API for brief summary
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
              content: `Summarize this webpage in ONE brief sentence (max 100 characters):\n\n${content}`
            }],
            temperature: 0.3,
            max_tokens: 50
          })
        });

        if (!response.ok) {
          console.error('Groq API error:', response.status);
          sendResponse({ success: false, error: 'API error' });
          return;
        }

        const data = await response.json();
        const summary = data.choices[0]?.message?.content?.trim() || 'Could not generate summary';

        // Show notification with summary
        chrome.notifications.create({
          type: 'basic',
          iconUrl: 'icons/icon48.png',
          title: `📝 ${domain}`,
          message: summary,
          priority: 1
        });

        console.log(`📝 Summary notification created for ${domain}: ${summary}`);
        sendResponse({ success: true, summary });
      } catch (error) {
        console.error('Summary notification error:', error);
        sendResponse({ success: false, error: String(error) });
      }
    })();
    return true;
  } else if (message.type === 'recommendationsLoaded') {
    (async () => {
      try {
        const { videoData } = message;
        if (!videoData || !videoData.videos || videoData.videos.length === 0) {
          sendResponse({ videos: [] });
          return;
        }

        const items = videoData.videos.map(v => ({ id: v.id, text: v.title }));
        const decisions = await classifyFeedItemsGroq('youtube', items, LLM_FILTER_SETTINGS.profile);

        const allowedVideos = decisions
          .filter(d => d.action === 'ALLOW')
          .map(d => ({ id: d.id, reason: 'Allowed by AI' }));

        sendResponse({ videos: allowedVideos });
      } catch (error) {
        console.error("Error in recommendationsLoaded handler:", error);
        sendResponse({ videos: [] });
      }
    })();
    return true;
  } else if (message.type === 'newVideoLoaded') {
    (async () => {
      try {
        const { videoTitle } = message;
        const decisions = await classifyFeedItemsGroq('youtube', [{ id: 'current', text: videoTitle }], LLM_FILTER_SETTINGS.profile);
        const decision = decisions[0];

        let rating = 'relevant';
        if (decision.action === 'BLOCK') rating = 'avoid';

        sendResponse({
          evaluation_rating: rating,
          evaluation_context: decision.reason || 'AI Evaluation'
        });
      } catch (error) {
        console.error("Error in newVideoLoaded handler:", error);
        sendResponse({ evaluation_rating: 'not_sure', evaluation_context: 'Error analyzing' });
      }
    })();
    return true;
  }

  return true;
});

chrome.commands.onCommand.addListener((command) => {
  if (command === 'toggle_flow') {
    if (STATE.flow.inFlow) stopFlow();
    else startFlow(1);
  }
});