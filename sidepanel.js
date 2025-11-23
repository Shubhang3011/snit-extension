/**
 * AI Flow State Facilitator - Side Panel Logic
 */

// Elements
const sessionStatus = document.getElementById('session-status');
const sessionTime = document.getElementById('session-time');
const sessionLevel = document.getElementById('session-level');
const sessionBlocked = document.getElementById('session-blocked');
const activeDomainText = document.getElementById('active-domain-text');

const totalFocusTime = document.getElementById('total-focus-time');
const focusMessage = document.getElementById('focus-message');

const workList = document.getElementById('work-list');
const distractionList = document.getElementById('distraction-list');
const sessionList = document.getElementById('session-list');
const notesList = document.getElementById('notes-list');
const groupTabsBtn = document.getElementById('group-tabs-btn');
const freezeTabsBtn = document.getElementById('freeze-tabs-btn');
const tabStatus = document.getElementById('tab-status');

// Init
document.addEventListener('DOMContentLoaded', () => {
    update();
    setInterval(update, 2000); // Update every 2 seconds

    // Tab Management Handlers
    if (groupTabsBtn) {
        groupTabsBtn.addEventListener('click', () => {
            tabStatus.textContent = 'Grouping tabs...';
            chrome.runtime.sendMessage({ type: 'group_tabs' }, (response) => {
                tabStatus.textContent = 'Tabs grouped! 💼🚫';
                setTimeout(() => { tabStatus.textContent = ''; }, 3000);
            });
        });
    }

    if (freezeTabsBtn) {
        freezeTabsBtn.addEventListener('click', () => {
            tabStatus.textContent = 'Freezing tabs...';
            chrome.runtime.sendMessage({ type: 'freeze_tabs' }, (response) => {
                tabStatus.textContent = `Froze ${response.count} tabs ❄️`;
                setTimeout(() => { tabStatus.textContent = ''; }, 3000);
            });
        });
    }
});

function update() {
    // 1. Get State
    chrome.runtime.sendMessage({ type: 'get_state' }, (response) => {
        if (response && response.flow) {
            renderSessionCard(response.flow);
        }
    });

    const allSitesList = document.getElementById('all-sites-list');
    const showAllSitesBtn = document.getElementById('show-all-sites-btn');
    const pieChartCanvas = document.getElementById('activity-pie-chart');
    const viewTodayBtn = document.getElementById('view-today');
    const viewAllBtn = document.getElementById('view-all');

    // Event listener for Show All
    if (showAllSitesBtn) {
        showAllSitesBtn.addEventListener('click', () => {
            showAllSites = true;
            update();
        });
    }

    // Event listeners for View Toggle
    if (viewTodayBtn && viewAllBtn) {
        viewTodayBtn.addEventListener('click', () => {
            viewMode = 'today';
            viewTodayBtn.className = 'toggle-btn active';
            viewTodayBtn.style.background = '#334155';
            viewTodayBtn.style.color = 'white';
            viewTodayBtn.style.border = 'none';

            viewAllBtn.className = 'toggle-btn';
            viewAllBtn.style.background = 'transparent';
            viewAllBtn.style.color = '#94a3b8';
            viewAllBtn.style.border = '1px solid #334155';
            update();
        });

        viewAllBtn.addEventListener('click', () => {
            viewMode = 'all';
            viewAllBtn.className = 'toggle-btn active';
            viewAllBtn.style.background = '#334155';
            viewAllBtn.style.color = 'white';
            viewAllBtn.style.border = 'none';

            viewTodayBtn.className = 'toggle-btn';
            viewTodayBtn.style.background = 'transparent';
            viewTodayBtn.style.color = '#94a3b8';
            viewTodayBtn.style.border = '1px solid #334155';
            update();
        });
    }

    // 2. Get Domain Stats
    chrome.runtime.sendMessage({ type: 'get_domain_stats' }, (response) => {
        let stats = {};
        if (viewMode === 'today') {
            const today = new Date().toLocaleDateString();
            stats = (response.daily && response.daily[today]) ? response.daily[today] : {};
        } else {
            stats = response.allTime || {};
        }

        renderHeatlist(stats);
        renderActiveDomain(stats);
        renderPieChart(stats);
        renderAllSites(stats);
    });

    // ... (rest of update function)
}

// State for UI
let showAllSites = false;
let viewMode = 'today'; // 'today' or 'all'

// ... (existing functions)

function renderPieChart(stats) {
    if (!stats || !pieChartCanvas) return;

    const ctx = pieChartCanvas.getContext('2d');
    const width = pieChartCanvas.width;
    const height = pieChartCanvas.height;
    const radius = Math.min(width, height) / 2;

    // Prepare data: Top domains + Others
    let items = Object.entries(stats)
        .map(([domain, data]) => ({
            domain,
            value: data.totalTimeMs,
            type: data.type
        }))
        .sort((a, b) => b.value - a.value);

    const total = items.reduce((acc, item) => acc + item.value, 0);

    if (total === 0) {
        // Draw empty circle
        ctx.clearRect(0, 0, width, height);
        ctx.beginPath();
        ctx.arc(width / 2, height / 2, radius - 10, 0, 2 * Math.PI);
        ctx.strokeStyle = '#334155';
        ctx.lineWidth = 20;
        ctx.stroke();
        return;
    }

    // Group small items into "Other"
    if (items.length > 8) {
        const top = items.slice(0, 8);
        const otherValue = items.slice(8).reduce((acc, item) => acc + item.value, 0);
        items = [...top, { domain: 'Others', value: otherValue, type: 'unknown' }];
    }

    let startAngle = 0;
    ctx.clearRect(0, 0, width, height);

    items.forEach(item => {
        if (item.value === 0) return;
        const sliceAngle = (item.value / total) * 2 * Math.PI;

        ctx.beginPath();
        ctx.moveTo(width / 2, height / 2);
        ctx.arc(width / 2, height / 2, radius - 10, startAngle, startAngle + sliceAngle);
        ctx.closePath();

        // Color based on type
        if (item.type === 'work') ctx.fillStyle = '#10b981'; // Green
        else if (item.type === 'distraction') ctx.fillStyle = '#ef4444'; // Red
        else ctx.fillStyle = '#64748b'; // Gray

        ctx.fill();

        // Border
        ctx.strokeStyle = '#0f172a'; // Background color
        ctx.lineWidth = 2;
        ctx.stroke();

        startAngle += sliceAngle;
    });
}

function renderAllSites(stats) {
    if (!stats || !allSitesList) return;

    const domains = Object.entries(stats)
        .sort((a, b) => b[1].totalTimeMs - a[1].totalTimeMs);

    allSitesList.innerHTML = '';

    if (domains.length === 0) {
        allSitesList.innerHTML = '<li style="text-align:center;color:#9ca3af;">No data yet</li>';
        if (showAllSitesBtn) showAllSitesBtn.style.display = 'none';
        return;
    }

    // Determine what to show
    const limit = showAllSites ? domains.length : 10;
    const visibleDomains = domains.slice(0, limit);

    visibleDomains.forEach(([domain, data]) => {
        const li = document.createElement('li');
        const min = Math.floor(data.totalTimeMs / 60000);
        const isWork = data.type === 'work';
        const isDistraction = data.type === 'distraction';

        li.innerHTML = `
            <div style="display:flex; flex-direction:column; gap:2px;">
                <span style="font-weight:500; color:#f8fafc;">${domain}</span>
                <span style="font-size:0.75rem; color:#94a3b8;">${min} min</span>
            </div>
            <div class="domain-controls">
                <button class="type-toggle ${isWork ? 'active' : ''}" data-domain="${domain}" data-type="work" title="Mark as Work">💼</button>
                <button class="type-toggle ${isDistraction ? 'active' : ''}" data-domain="${domain}" data-type="distraction" title="Mark as Distraction">🚫</button>
            </div>
        `;

        // Add event listeners
        li.querySelectorAll('.type-toggle').forEach(btn => {
            btn.addEventListener('click', () => {
                const newType = btn.dataset.type;
                chrome.runtime.sendMessage({
                    type: 'update_domain_type',
                    domain: domain,
                    category: newType
                }, () => {
                    update();
                });
            });
        });

        allSitesList.appendChild(li);
    });

    // Handle Show All button
    const showAllSitesBtn = document.getElementById('show-all-sites-btn');
    if (showAllSitesBtn) {
        if (!showAllSites && domains.length > 10) {
            showAllSitesBtn.style.display = 'block';
            showAllSitesBtn.textContent = `Show All (${domains.length})`;
        } else {
            showAllSitesBtn.style.display = 'none';
        }
    }
}
