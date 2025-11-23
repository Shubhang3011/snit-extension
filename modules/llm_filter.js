import { STATE } from './state.js';

export const LLM_FILTER_SETTINGS = {
    enabledSites: {
        youtube: true,
        twitter: true,
        reddit: true
    },
    profile: `Allow educational, technical, scientific, coding, research and long-form useful content.
Block clickbait, gossip, drama, politics, influencers, low-effort entertainment, outrage-bait,
and anything irrelevant to focus.`,
    model: 'llama-3.1-8b-instant'
};

export async function classifyFeedItemsGroq(site, items, profileText) {
    if (!STATE.settings.groqApiKey) {
        console.warn('🛡️ No Groq API key - allowing all');
        return items.map(i => ({ id: i.id, action: 'ALLOW' }));
    }
    if (!items.length) return [];

    let system = `
You are a content filter for focus mode on ${site}. Profile: ${profileText}

For each item, decide: ALLOW or BLOCK.
**CRITICAL: BIAS TOWARD ALLOW**. If there's ANY potential educational, technical, or useful value—even slight—ALLOW it. Only BLOCK obvious, clear distractions with no redeeming focus value.
- ALLOW examples: "NASA Spaceflight Update" (science), "Python Tutorial for Beginners" (coding), "AI Ethics Discussion" (tech), "Data Science Career Tips" (learning), "Physics Explainer" (educational), neutral titles like "Tech News Weekly".
- BLOCK examples: "VALORANT Funny Moments" (gaming/entertainment), "Prank Challenge Gone Wrong" (vlogs), "Top 10 Memes" (low-effort), "Celebrity Drama" (gossip).

If doubt, ambiguity, or neutral (e.g., short title, no clear category), **ALWAYS ALLOW** to avoid over-filtering. Gaming/VALORANT/CS:GO etc. BLOCK unless explicitly "development" or "tutorial".

Site-specific:
`.trim();

    if (site === 'youtube') {
        system += `
YouTube: Favor channels like NASA, freeCodeCamp, 3Blue1Brown; allow long-form (10+ min) if technical. Block shorts (<1 min), reactions, montages.`;
    } // ... add twitter/reddit as before

    system += `

Return ONLY valid JSON array: [{"id":"...","action":"ALLOW"|"BLOCK"}, ...]
No extra text, explanations, or markdown.`;

    const user = items.map((i, idx) => `Item ${idx + 1}: ID: ${i.id}\nTEXT: "${i.text}"`).join('\n\n---\n\n');

    try {
        const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
            method: "POST",
            headers: {
                "Authorization": `Bearer ${STATE.settings.groqApiKey}`,
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                model: LLM_FILTER_SETTINGS.model,
                messages: [
                    { role: "system", content: system },
                    { role: "user", content: user }
                ],
                temperature: 0, // Zero for deterministic, less random BLOCKs
                max_tokens: 400
            })
        });

        if (!res.ok) {
            const errText = await res.text();
            console.error(`🛡️ Groq API Error ${res.status}:`, errText);
            throw new Error(`Groq failed: ${res.status}`);
        }

        const data = await res.json();
        let text = data.choices[0]?.message?.content?.trim() || '';
        console.log(`🛡️ Raw Groq Response for ${site}:`, text); // DEBUG: See exact output

        let parsed = [];
        try {
            parsed = JSON.parse(text);
        } catch {
            const jsonMatch = text.match(/\[[\s\S]*\]/);
            if (jsonMatch) {
                parsed = JSON.parse(jsonMatch[0]);
            }
        }

        const map = new Map();
        parsed.forEach(p => {
            if (p?.id && (p.action === 'ALLOW' || p.action === 'BLOCK')) {
                map.set(p.id, p.action.toUpperCase());
            }
        });

        const decisions = items.map(i => ({
            id: i.id,
            action: map.get(i.id) || 'ALLOW' // Strong default
        }));

        const blockedCount = decisions.filter(d => d.action === 'BLOCK').length;
        console.log(`🛡️ ${site} Filter Results: ${blockedCount}/${items.length} blocked. Details:`, decisions); // DEBUG

        return decisions;
    } catch (err) {
        console.error("🛡️ Groq feed filter error:", err);
        return items.map(i => ({ id: i.id, action: "ALLOW" }));
    }
}

export async function shouldFilterForSite(site) {
    const flow = STATE.flow;
    if (!flow.inFlow || flow.level !== 1) return false;
    return !!LLM_FILTER_SETTINGS.enabledSites[site];
}