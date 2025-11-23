// Main Content Script

let lastPingTime = 0;
const PING_INTERVAL = 5000;

function sendPing() {
    const now = Date.now();
    if (now - lastPingTime > PING_INTERVAL) {
        lastPingTime = now;
        if (chrome.runtime && chrome.runtime.id) {
            chrome.runtime.sendMessage({ type: 'activity_ping' }).catch(() => { });
        }
    }
}

['keydown', 'mousemove', 'click', 'scroll', 'focus'].forEach(event => {
    window.addEventListener(event, sendPing, { passive: true });
});

sendPing();

// Send page content for summarization
function capturePageContent() {
    if (chrome.runtime && chrome.runtime.id) {
        const content = document.body.innerText || '';
        console.log(`📄 Capturing page content (${content.length} chars) for tab`); // DEBUG
        chrome.runtime.sendMessage({
            type: 'tab_content',
            content
        }).then(() => {
            console.log('📄 Content sent successfully');
        }).catch((err) => {
            console.log('📄 Error sending tab content:', err);
        });
    }
}

// Capture content immediately and after page load
setTimeout(capturePageContent, 500);
window.addEventListener('load', () => setTimeout(capturePageContent, 500));

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.type === 'show_summary') {
        if (message.summary && message.previousUrl) {
            console.log('Received summary:', message.summary);
        }
    } else if (message.type === 'apply_context_blocking') {
        // Placeholder for context-aware blocking
    }
    return true;
});

console.log('📄 Content script loaded');