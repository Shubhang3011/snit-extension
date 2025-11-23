import { STATE, saveState } from './state.js';

export async function classifyUrlWithGroq(url, domain) {
    if (!STATE.settings.groqApiKey) return 'unknown';

    try {
        const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${STATE.settings.groqApiKey}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                model: 'llama-3.3-70b-versatile',
                messages: [{
                    role: 'user',
                    content: `Classify "${url}": Is it work (coding, docs, learning, articles) or distraction (social media like Instagram/Facebook/Twitter, entertainment, games, shopping)? Reply ONLY: work or distraction.`
                }],
                temperature: 0.1,
                max_tokens: 5
            })
        });

        if (!response.ok) {
            console.error('Groq error:', response.status);
            return 'unknown';
        }

        const data = await response.json();
        const text = (data.choices[0]?.message?.content?.trim().toLowerCase() || 'unknown');

        let type = 'unknown', category = 'unknown';
        if (text.includes('work')) {
            type = 'work';
            category = 'work';
        } else if (text.includes('distraction')) {
            type = 'distraction';
            category = 'distraction';
        }

        if (!STATE.domainStats[domain]) {
            STATE.domainStats[domain] = {
                totalTimeMs: 0,
                workTimeMs: 0,
                distractionTimeMs: 0,
                lastVisitedAt: Date.now(),
                type: type,
                category: category
            };
        } else {
            STATE.domainStats[domain].type = type;
            STATE.domainStats[domain].category = category;
        }

        saveState();

        // Notification removed - handled by checkBlocking in flow.js

        return category;
    } catch (error) {
        console.error('Groq error:', error);
        return 'unknown';
    }
}

export async function checkAndClassifyDomain(domain) {
    if (!domain || !STATE.settings.groqApiKey) return;
    if (STATE.domainStats[domain] && STATE.domainStats[domain].category && STATE.domainStats[domain].category !== 'unknown') {
        return STATE.domainStats[domain].category;
    }
    if (domain.startsWith('chrome') || domain.startsWith('extension')) return;
    console.log('🤖 Classifying:', domain);
    return await classifyUrlWithGroq(`https://${domain}`, domain);
}

export function updateDomainType(domain, type) {
    if (!STATE.domainStats[domain]) {
        STATE.domainStats[domain] = {
            totalTimeMs: 0,
            workTimeMs: 0,
            distractionTimeMs: 0,
            lastVisitedAt: Date.now(),
            type: type,
            category: type
        };
    } else {
        STATE.domainStats[domain].type = type;
        STATE.domainStats[domain].category = type;
    }
    saveState();
}
