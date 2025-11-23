// LLM Feed Filtering - Exact Reference Implementation
// Based on youtube-addiction-rehab-chrome-extension

// Visual Styles
const STYLES = {
    analyzing: {
        pointerEvents: 'none',
        border: '1px dashed gray',
        borderRadius: '10px',
        contentOpacity: '0', // HIDE content while analyzing
        filter: ''
    },
    blocked: {
        pointerEvents: 'none',
        border: '',
        borderRadius: '',
        contentOpacity: '', // Visible but blurred
        filter: 'blur(10px) grayscale(1)'
    },
    allowed: {
        pointerEvents: 'auto',
        border: '',
        borderRadius: '',
        contentOpacity: '',
        filter: ''
    }
};

function getContentElement(node) {
    // Home feed uses #content, Sidebar uses #dismissible
    return node.querySelector('#content') || node.querySelector('#dismissible');
}

function applyStyle(node, styleType) {
    const style = STYLES[styleType];
    if (!style) return;

    node.style.pointerEvents = style.pointerEvents;
    if (style.border !== undefined) node.style.border = style.border;
    if (style.borderRadius !== undefined) node.style.borderRadius = style.borderRadius;
    if (style.filter !== undefined) node.style.filter = style.filter;

    const content = getContentElement(node);
    if (content && style.contentOpacity !== undefined) {
        content.style.opacity = style.contentOpacity;
    }
}

async function evaluateAndFilterVideos(nodes) {
    const videos = [];
    nodes.forEach((node, index) => {
        const titleEl = node.querySelector('#video-title');
        const title = titleEl ? titleEl.textContent.trim() : '';
        const id = `v-${index}-${Math.floor(Math.random() * 10000)}`;
        node.dataset.videoId = id;
        videos.push({ id, title });
    });

    const videoData = { videos };

    try {
        const response = await chrome.runtime.sendMessage({
            type: 'recommendationsLoaded',
            videoData
        });

        nodes.forEach((renderer) => {
            const id = renderer.dataset.videoId;
            // Reference Logic: Find in response.videos. If found -> ALLOWED. Else -> BLOCKED.
            const result = response && response.videos && response.videos.find(v => v.id === id);

            if (result) {
                applyStyle(renderer, 'allowed');
            } else {
                applyStyle(renderer, 'blocked');
            }
        });
    } catch (error) {
        console.error("Error in evaluateAndFilterVideos:", error);
        // Fail-safe: Allow all if error
        nodes.forEach(node => applyStyle(node, 'allowed'));
    }
}

function processVideoBatch(nodes) {
    // Apply analyzing style immediately
    nodes.forEach(node => {
        applyStyle(node, 'analyzing');
        node.dataset.flowStatus = 'analyzing';
    });

    evaluateAndFilterVideos(nodes);
}

function analyzeHome() {
    const primaryElement = document.querySelector('ytd-browse #primary');
    if (!primaryElement) return;

    const observer = new MutationObserver((mutations) => {
        const videoRecommendations = document.querySelectorAll('ytd-rich-item-renderer');
        const newVideos = Array.from(videoRecommendations).filter(node => !node.dataset.flowStatus);

        if (newVideos.length > 0) {
            processVideoBatch(newVideos);
        }
    });

    observer.observe(primaryElement, { childList: true, subtree: true });

    // Initial scan
    const initialVideos = document.querySelectorAll('ytd-rich-item-renderer');
    processVideoBatch(Array.from(initialVideos).filter(node => !node.dataset.flowStatus));
}

function analyzeRecommendation() {
    const secondaryElement = document.querySelector('ytd-watch-flexy #secondary');
    if (!secondaryElement) return;

    const observer = new MutationObserver((mutations) => {
        const videoRecommendations = document.querySelectorAll('ytd-compact-video-renderer');
        const newVideos = Array.from(videoRecommendations).filter(node => !node.dataset.flowStatus);

        if (newVideos.length > 0) {
            processVideoBatch(newVideos);
        }
    });

    observer.observe(secondaryElement, { childList: true, subtree: true });

    // Initial scan
    const initialVideos = document.querySelectorAll('ytd-compact-video-renderer');
    processVideoBatch(Array.from(initialVideos).filter(node => !node.dataset.flowStatus));
}

function hideShorts() {
    const styleId = 'flow-hide-shorts';
    if (!document.getElementById(styleId)) {
        const style = document.createElement('style');
        style.id = styleId;
        style.textContent = `
            ytd-rich-shelf-renderer[is-shorts], 
            ytd-reel-shelf-renderer, 
            ytd-shorts {
                display: none !important;
            }
        `;
        document.head.appendChild(style);
    }
}

// Main Entry Point
function init() {
    if (!location.hostname.includes('youtube.com')) return;

    // Check Flow State first
    chrome.runtime.sendMessage({ type: 'get_state' }, (response) => {
        if (chrome.runtime.lastError || !response || !response.flow) return;

        const { inFlow, level } = response.flow;
        // Gentle Mode Check (Level 1)
        if (!inFlow || level !== 1) {
            return;
        }

        hideShorts();

        document.addEventListener('yt-navigate-start', () => {
            // Cleanup if needed
        });

        document.addEventListener('yt-page-data-updated', () => {
            if (location.pathname === '/' || location.pathname.includes('/feed')) {
                analyzeHome();
            } else if (location.pathname.includes('/watch')) {
                analyzeRecommendation();
            }
        });

        if (location.pathname === '/' || location.pathname.includes('/feed')) {
            analyzeHome();
        } else if (location.pathname.includes('/watch')) {
            analyzeRecommendation();
        }
    });
}

init();
