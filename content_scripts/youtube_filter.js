// content_scripts/youtube_filter.js
(function () {
    'use strict';

    console.log('🎬 YouTube Filter Loaded - CODING + SCIENCE + INFO MODE');

    const VIDEO_SELECTOR =
        'ytd-rich-item-renderer, ytd-video-renderer, ytd-grid-video-renderer, ytd-compact-video-renderer';

    // Inject a global style so blur + grayscale always win over YouTube's styles
    const style = document.createElement('style');
    style.textContent = `
        [data-flow-blocked="true"] {
            opacity: 0.15 !important;
            filter: blur(6px) grayscale(100%) !important;
            pointer-events: none !important;
        }
    `;
    document.documentElement.appendChild(style);

    // Only allow: coding + science + informational / educational content
    const ALLOWED_KEYWORDS = [
        // Coding / CS / Tech
        'coding',
        'programming',
        'code ',
        'developer',
        'software',
        'python',
        'java ',
        'javascript',
        'typescript',
        'react',
        'node',
        'c++',
        'c programming',
        'c language',
        'machine learning',
        'deep learning',
        'ai',
        'artificial intelligence',
        'computer science',
        'cs ',
        'system design',
        'database',
        'dbms',
        'sql',
        'dsa',
        'data structures',
        'algorithms',
        'competitive programming',
        'leetcode',
        'codeforces',

        // Science
        'science',
        'scientific',
        'physics',
        'chemistry',
        'biology',
        'biotech',
        'astronomy',
        'astrophysics',
        'space',
        'cosmology',
        'quantum',
        'experiment',
        'research',
        'genetics',
        'evolution',
        'neuroscience',

        // Informational / Educational
        'education',
        'educational',
        'information',
        'informative',
        'explained',
        'explain',
        'documentary',
        'analysis',
        'news analysis',
        'history',
        'geography',
        'university',
        'college lecture',
        'lecture',
        'course',
        'tutorial',
        'how to',
        'learn',
        'learning',
        'knowledge',
        'facts',
        'why ',
        'what is',
        'how does',

        // Tech / engineering factual
        'technology',
        'tech',
        'engineering',
        'robotics',
        'electronics',
        'embedded',
        'signal processing'
    ];

    let active = false;
    let observer = null;
    let intervalId = null;

    function getVideoTitleText(video) {
        const titleEl =
            video.querySelector('#video-title') ||
            video.querySelector('a#video-title') ||
            video.querySelector('h3 a') ||
            video.querySelector('yt-formatted-string#video-title');

        const titleText =
            (titleEl?.innerText || titleEl?.textContent || '').toLowerCase().trim();

        return titleText;
    }

    function isAllowedVideo(video) {
        const titleText = getVideoTitleText(video);
        if (!titleText) return false;

        return ALLOWED_KEYWORDS.some(kw => titleText.includes(kw));
    }

    function blockVideo(video) {
        if (video.dataset.flowBlocked === 'true') return;
        video.dataset.flowBlocked = 'true';
    }

    function unblockVideo(video) {
        if (!video.dataset.flowBlocked && !video.dataset.flowProcessed) return;
        delete video.dataset.flowBlocked;
        delete video.dataset.flowProcessed;
    }

    function filterVideos() {
        const videos = document.querySelectorAll(VIDEO_SELECTOR);
        let processedCount = 0;
        let blockedCount = 0;

        videos.forEach(video => {
            if (video.dataset.flowProcessed === 'true') return;

            video.dataset.flowProcessed = 'true';
            processedCount++;

            if (isAllowedVideo(video)) {
                // Ensure allowed ones are clean
                unblockVideo(video);
            } else {
                blockVideo(video);
                blockedCount++;
            }
        });

        if (processedCount > 0) {
            const pct =
                processedCount > 0
                    ? Math.round((blockedCount / processedCount) * 100)
                    : 0;
            console.log(
                `🎬 EDUCATIONAL FILTER: processed=${processedCount}, blocked=${blockedCount} (${pct}%)`
            );
        }
    }

    async function checkFlowStatus() {
        try {
            const res = await chrome.runtime.sendMessage({ type: 'get_flow_status' });
            return !!(res && res.inFlow && res.level === 1);
        } catch (e) {
            console.error('Flow status check failed:', e);
            return false;
        }
    }

    function startFiltering() {
        if (active) return;
        active = true;

        // Reset previous marks
        document.querySelectorAll(VIDEO_SELECTOR).forEach(v => {
            delete v.dataset.flowProcessed;
            delete v.dataset.flowBlocked;
        });

        console.log('🎬 Starting CODING + SCIENCE + INFO filtering…');

        // Initial run
        setTimeout(filterVideos, 500);

        // Watch DOM changes
        observer = new MutationObserver(() => {
            if (!active) return;
            filterVideos();
        });
        observer.observe(document.body, { childList: true, subtree: true });

        // Periodic safety run (for lazy-loaded content)
        intervalId = setInterval(() => {
            if (!active) return;
            filterVideos();
        }, 2500);
    }

    function stopFiltering() {
        if (!active) return;
        active = false;

        console.log('🎬 Stopping CODING + SCIENCE + INFO filtering…');

        if (observer) {
            observer.disconnect();
            observer = null;
        }
        if (intervalId) {
            clearInterval(intervalId);
            intervalId = null;
        }

        // Unblock everything
        document.querySelectorAll(VIDEO_SELECTOR).forEach(video => {
            unblockVideo(video);
        });
    }

    // React to flow mode changes from background
    chrome.runtime.onMessage.addListener(message => {
        if (message?.type === 'flow_status_changed') {
            if (message.inFlow && message.level === 1) {
                startFiltering();
            } else {
                stopFiltering();
            }
        }
    });

    // Auto-start if already in gentle flow when the tab loads
    (async function () {
        const inGentleFlow = await checkFlowStatus();
        console.log(
            `🎬 Initial flow status: ${inGentleFlow ? 'GENTLE FLOW ACTIVE' : 'not in flow'
            }`
        );
        if (inGentleFlow) {
            startFiltering();
        }
    })();
})();
