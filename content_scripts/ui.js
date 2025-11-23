// UI and Ad Blocking

// Minimal ad blocking
function blockAllAds() {
    const style = document.createElement('style');
    style.id = 'flow-ad-blocker';
    style.textContent = `
        iframe[src*="ads"],
        iframe[src*="doubleclick"],
        iframe[src*="googlesyndication"] {
            display: none !important;
        }
    `;
    if (!document.getElementById('flow-ad-blocker')) {
        document.head.appendChild(style);
    }
}

// Summary popup
function showSummaryPopup(summary, previousUrl) {
    const existing = document.getElementById('flow-summary-popup');
    if (existing) existing.remove();

    const popup = document.createElement('div');
    popup.id = 'flow-summary-popup';
    popup.style.cssText = `
        position: fixed;
        top: 50%;
        left: 50%;
        transform: translate(-50%, -50%);
        background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
        color: white;
        padding: 24px;
        border-radius: 12px;
        box-shadow: 0 10px 40px rgba(0,0,0,0.3);
        z-index: 999999;
        max-width: 500px;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    `;

    let host = '';
    try { host = new URL(previousUrl).hostname; } catch { host = previousUrl || ''; }

    popup.innerHTML = `
        <h3 style="margin: 0 0 12px; font-size: 18px; font-weight: bold;">📖 Summary of Previous Tab</h3>
        <p style="margin: 0 0 8px; font-size: 12px; opacity: 0.8;">${host}</p>
        <p style="margin: 0 0 16px; font-size: 14px; line-height: 1.6;">${summary}</p>
        <button id="flow-summary-close" style="
            background: white;
            color: #667eea;
            border: none;
            padding: 8px 16px;
            border-radius: 6px;
            cursor: pointer;
            font-weight: bold;
            font-size: 14px;
        ">Got it!</button>
    `;

    document.body.appendChild(popup);
    document.getElementById('flow-summary-close').addEventListener('click', () => popup.remove());
    setTimeout(() => popup.remove(), 10000);
}
