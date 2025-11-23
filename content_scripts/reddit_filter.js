// Add this as content_scripts/reddit_filter.js
// Reddit Feed Filter Content Script
// Robust implementation for subreddit feeds, home, search.
// Activates only in gentle flow (level 1).
// Observes post mutations, batches, defaults to show on error.

(function () {
    'use strict';

    // Config
    const BATCH_SIZE = 10;
    const DEBOUNCE_MS = 1000;
    const MAX_RETRIES = 3;
    const RETRY_DELAY = 2000;

    let isFiltering = false;
    let debounceTimer = null;
    let processedPosts = new Set();
    let currentBatch = [];
    let retryCounts = new Map();

    // Reddit selectors (robust for old/new Reddit)
    const POST_SELECTORS = {
        container: '.Post, [data-testid="post-container"], ._1oQyIsiAZYte49fKQadjYg[data-click-id="background"]',
        title: 'h3, .SQ5uAWUhXqKae_4mMnqH, [data-click-id="title"] a',
        id: '.Post a[href*="/comments/"], [data-permalink] a[href*="/comments/"]',
        subreddit: '.Subreddit, [data-testid="post-subreddit"]'
    };

    // Check gentle flow
    async function isInGentleFlow() {
        try {
            const response = await chrome.runtime.sendMessage({ type: 'get_flow_status' });
            return response && response.inFlow && response.level === 1;
        } catch (error) {
            console.error('Error checking flow status:', error);
            return false;
        }
    }

    // Extract post data
    function extractPostData(container) {
        const titleEl = container.querySelector(POST_SELECTORS.title);
        const idEl = container.querySelector(POST_SELECTORS.id);
        if (!titleEl || !idEl) return null;

        const title = titleEl.textContent?.trim() || '';
        const href = idEl.href || '';
        const postIdMatch = href.match(/comments\/([a-zA-Z0-9]+(?:\..+)?)/);
        const postId = postIdMatch ? postIdMatch[1] : null;

        if (!title || !postId) return null;

        // Get subreddit if available
        const subEl = container.querySelector(POST_SELECTORS.subreddit);
        const subreddit = subEl ? subEl.textContent?.trim().replace('r/', '') : '';

        return {
            id: postId,
            text: `${subreddit ? `[r/${subreddit}] ` : ''}${title.substring(0, 300)}`,
            element: container,
            href: href
        };
    }

    // Collect posts
    function collectPosts() {
        const posts = [];
        const containers = document.querySelectorAll(POST_SELECTORS.container);
        containers.forEach(container => {
            const data = extractPostData(container);
            if (data && !processedPosts.has(data.id)) {
                posts.push(data);
                processedPosts.add(data.id);
            }
        });
        return posts;
    }

    // Classify batch
    async function classifyBatch(batch) {
        if (batch.length === 0) return [];

        try {
            const site = 'reddit';
            const decisions = await chrome.runtime.sendMessage({
                type: 'classify_feed',
                site: site,
                items: batch.map(item => ({ id: item.id, text: item.text }))
            });

            const allowedIds = new Set(decisions.filter(d => d.action === 'ALLOW').map(d => d.id));

            batch.forEach(item => {
                if (!allowedIds.has(item.id)) {
                    hidePost(item.element);
                }
            });

            return decisions;
        } catch (error) {
            console.error('Classification error:', error);
            batch.forEach(item => showPost(item.element));
            return batch.map(item => ({ id: item.id, action: 'ALLOW' }));
        }
    }

    // Hide post
    function hidePost(element) {
        if (!element) return;
        element.style.display = 'none';
        element.style.opacity = '0';
        element.style.height = '0';
        element.style.overflow = 'hidden';
        element.classList.add('flow-blocked');
    }

    // Show post
    function showPost(element) {
        if (!element) return;
        element.style.display = '';
        element.style.opacity = '';
        element.style.height = '';
        element.style.overflow = '';
        element.classList.remove('flow-blocked');
    }

    // Process posts
    async function processPosts(posts) {
        if (posts.length === 0) return;

        currentBatch.push(...posts);

        if (currentBatch.length >= BATCH_SIZE || !debounceTimer) {
            const batchToProcess = [...currentBatch];
            currentBatch = [];

            const key = batchToProcess.map(p => p.id).join(',');
            let retries = retryCounts.get(key) || 0;

            try {
                await classifyBatch(batchToProcess);
                retryCounts.delete(key);
            } catch (error) {
                retries++;
                if (retries < MAX_RETRIES) {
                    retryCounts.set(key, retries);
                    setTimeout(() => processPosts(batchToProcess), RETRY_DELAY * retries);
                } else {
                    console.warn('Max retries exceeded, allowing all');
                    batchToProcess.forEach(item => showPost(item.element));
                }
            }
        }
    }

    // Setup observer
    function setupObserver() {
        if (isFiltering) return;

        isInGentleFlow().then(inFlow => {
            if (!inFlow) {
                isFiltering = false;
                processedPosts.clear();
                return;
            }

            isFiltering = true;
            console.log('🛡️ Flow Reddit Filter: Activated (Gentle Mode)');

            const observer = new MutationObserver(() => {
                if (debounceTimer) clearTimeout(debounceTimer);
                debounceTimer = setTimeout(() => {
                    const posts = collectPosts();
                    if (posts.length > 0) {
                        processPosts(posts);
                    }
                }, DEBOUNCE_MS);
            });

            observer.observe(document.body, {
                childList: true,
                subtree: true,
                attributes: true,
                attributeFilter: ['style', 'class']
            });

            // Initial scan
            setTimeout(() => {
                const initialPosts = collectPosts();
                processPosts(initialPosts);
            }, 1000);

            // Periodic recheck
            setInterval(() => {
                const newPosts = collectPosts();
                if (newPosts.length > 0) {
                    processPosts(newPosts);
                }
            }, 5000);
        });
    }

    // Cleanup
    window.addEventListener('beforeunload', () => {
        isFiltering = false;
        processedPosts.clear();
    });

    // Listen for flow changes
    chrome.runtime.onMessage.addListener((message) => {
        if (message.type === 'flow_status_changed') {
            if (message.inFlow && message.level === 1) {
                setupObserver();
            } else {
                isFiltering = false;
                processedPosts.clear();
                document.querySelectorAll(POST_SELECTORS.container).forEach(el => showPost(el));
            }
        }
    });

    // Auto-init on Reddit feeds (home, subreddits, search)
    if (window.location.hostname.includes('reddit.com') || window.location.hostname.includes('old.reddit.com')) {
        const paths = ['/', '/r/', '/search', '/u/'];
        if (paths.some(p => window.location.pathname.startsWith(p))) {
            setupObserver();
        }
    }

})();