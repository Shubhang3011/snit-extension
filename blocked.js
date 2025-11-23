document.addEventListener('DOMContentLoaded', () => {
    const goHomeBtn = document.getElementById('go-home-btn');
    const allowSiteBtn = document.getElementById('allow-site-btn');
    const blockedSiteInfo = document.getElementById('blocked-site-info');
    const blockedDomainSpan = document.getElementById('blocked-domain');

    // Parse URL parameter
    const params = new URLSearchParams(window.location.search);
    const blockedUrl = params.get('url');

    if (goHomeBtn) {
        goHomeBtn.addEventListener('click', (e) => {
            e.preventDefault();
            chrome.tabs.update({ url: 'chrome://newtab' });
        });
    }

    if (blockedUrl) {
        try {
            const urlObj = new URL(blockedUrl);
            const domain = urlObj.hostname;

            // Show blocked info
            if (blockedDomainSpan && blockedSiteInfo) {
                blockedDomainSpan.textContent = domain;
                blockedSiteInfo.style.display = 'block';
            }

            // Enable Allow button
            if (allowSiteBtn) {
                allowSiteBtn.style.display = 'inline-block';
                allowSiteBtn.addEventListener('click', () => {
                    // Send message to background to mark as work
                    chrome.runtime.sendMessage({
                        type: 'update_domain_type',
                        domain: domain,
                        category: 'work'
                    }, () => {
                        // Redirect back to original URL
                        window.location.href = blockedUrl;
                    });
                });
            }
        } catch (e) {
            console.error('Invalid blocked URL:', blockedUrl);
        }
    }
});
