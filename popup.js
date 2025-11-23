/**
 * AI Flow State Facilitator - Tabbed Popup
 */

// Elements - Global
const statusText = document.getElementById('status-text');
const timerEl = document.getElementById('timer');
const levelBadge = document.getElementById('level-badge');

// Elements - Flow Tab
const startButtons = document.getElementById('start-buttons');
const stopBtn = document.getElementById('stop-btn');
const distractionList = document.getElementById('distraction-list');

// Elements - Analytics Tab
const viewTodayBtn = document.getElementById('view-today');
const viewAllBtn = document.getElementById('view-all');
const totalTimeEl = document.getElementById('total-time');
const pieChartCanvas = document.getElementById('activity-pie-chart');
const allSitesList = document.getElementById('all-sites-list');
const showAllSitesBtn = document.getElementById('show-all-sites-btn');

// Elements - Tab Management
const groupTabsBtn = document.getElementById('group-tabs-btn');
const freezeTabsBtn = document.getElementById('freeze-tabs-btn');
const tabStatus = document.getElementById('tab-status');
const sessionList = document.getElementById('session-list');

// State
let viewMode = 'today';
let showAllSites = false;

// Tab Navigation
document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
        // Update active tab button
        document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');

        // Update active tab content
        const tabName = btn.dataset.tab;
        document.querySelectorAll('.tab-content').forEach(content => content.classList.remove('active'));
        document.getElementById(`tab-${tabName}`).classList.add('active');

        // Reload data when switching to analytics tab
        if (tabName === 'analytics') {
            updateAnalytics();
        } else if (tabName === 'tabs') {
            updateSessions();
        }
    });
});

// Flow Controls
document.querySelectorAll('.btn-gentle, .btn-serious').forEach(btn => {
    btn.addEventListener('click', () => {
        const level = parseInt(btn.dataset.level);
        chrome.runtime.sendMessage({ type: 'start_flow', level }, () => update());
    });
});

stopBtn.addEventListener('click', () => {
    chrome.runtime.sendMessage({ type: 'stop_flow' }, () => update());
});

// Analytics Controls
viewTodayBtn.addEventListener('click', () => {
    viewMode = 'today';
    viewTodayBtn.classList.add('active');
    viewAllBtn.classList.remove('active');
    updateAnalytics();
});

viewAllBtn.addEventListener('click', () => {
    viewMode = 'all';
    viewAllBtn.classList.add('active');
    viewTodayBtn.classList.remove('active');
    updateAnalytics();
});

showAllSitesBtn.addEventListener('click', () => {
    showAllSites = true;
    updateAnalytics();
});

// Tab Management
groupTabsBtn.addEventListener('click', () => {
    tabStatus.textContent = 'Grouping tabs...';
    chrome.runtime.sendMessage({ type: 'group_tabs' }, () => {
        tabStatus.textContent = 'Tabs grouped! 💼🚫';
        setTimeout(() => { tabStatus.textContent = ''; }, 3000);
    });
});

freezeTabsBtn.addEventListener('click', () => {
    tabStatus.textContent = 'Freezing tabs...';
    chrome.runtime.sendMessage({ type: 'freeze_tabs' }, (response) => {
        tabStatus.textContent = `Froze ${response.count} tabs ❄️`;
        setTimeout(() => { tabStatus.textContent = ''; }, 3000);
    });
});

// Main Update Function
function update() {
    chrome.runtime.sendMessage({ type: 'get_state' }, (response) => {
        if (!response || !response.flow) return;

        const flow = response.flow;

        if (flow.inFlow) {
            statusText.textContent = 'Flow Active';
            levelBadge.textContent = getLevelName(flow.level);
            levelBadge.classList.remove('hidden');
            startButtons.classList.add('hidden');
            stopBtn.classList.remove('hidden');
            updateTimer(flow.startedAt);
        } else {
            statusText.textContent = 'Idle';
            levelBadge.classList.add('hidden');
            startButtons.classList.remove('hidden');
            stopBtn.classList.add('hidden');
            timerEl.textContent = '00:00';
        }
    });

    // Update top sites list
    chrome.runtime.sendMessage({ type: 'get_domain_stats' }, (response) => {
        if (!response || !response.allTime) return;

        const sorted = Object.entries(response.allTime)
            .sort((a, b) => b[1].totalTimeMs - a[1].totalTimeMs)
            .slice(0, 5);

        if (sorted.length === 0) {
            distractionList.innerHTML = '<li class="empty-state">Browse to see data...</li>';
            return;
        }

        distractionList.innerHTML = '';
        sorted.forEach(([domain, data]) => {
            const li = document.createElement('li');
            const minutes = Math.floor(data.totalTimeMs / 60000);
            const isWork = data.type === 'work';
            const isDistraction = data.type === 'distraction';

            li.innerHTML = `
                <span class="domain-name" title="${domain}">${domain}</span>
                <div class="domain-controls">
                    <span class="time-pill">${minutes}m</span>
                    <span class="type-toggle ${isWork ? 'active' : ''}" title="Mark as Work" data-type="work">💼</span>
                    <span class="type-toggle ${isDistraction ? 'active' : ''}" title="Mark as Distraction" data-type="distraction">🚫</span>
                </div>
            `;

            li.querySelectorAll('.type-toggle').forEach(toggle => {
                toggle.addEventListener('click', () => {
                    chrome.runtime.sendMessage({
                        type: 'update_domain_type',
                        domain: domain,
                        category: toggle.dataset.type
                    }, () => update());
                });
            });

            distractionList.appendChild(li);
        });
    });
}

function updateAnalytics() {
    chrome.runtime.sendMessage({ type: 'get_domain_stats' }, (response) => {
        if (!response) return;

        let stats = {};
        if (viewMode === 'today') {
            const today = new Date().toLocaleDateString();
            stats = (response.daily && response.daily[today]) ? response.daily[today] : {};
        } else {
            stats = response.allTime || {};
        }

        // Calculate total time
        const totalMs = Object.values(stats).reduce((sum, s) => sum + s.totalTimeMs, 0);
        const totalMinutes = Math.floor(totalMs / 60000);
        totalTimeEl.textContent = totalMinutes + 'm';

        // Render pie chart
        renderPieChart(stats);

        // Render all sites list
        renderAllSites(stats);
    });
}

function renderPieChart(stats) {
    const canvas = pieChartCanvas;
    const ctx = canvas.getContext('2d');
    const centerX = 100;
    const centerY = 100;
    const radius = 80;

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    const entries = Object.entries(stats).sort((a, b) => b[1].totalTimeMs - a[1].totalTimeMs);
    if (entries.length === 0) {
        ctx.fillStyle = '#334155';
        ctx.beginPath();
        ctx.arc(centerX, centerY, radius, 0, 2 * Math.PI);
        ctx.fill();
        return;
    }

    const total = entries.reduce((sum, [, data]) => sum + data.totalTimeMs, 0);
    let currentAngle = -Math.PI / 2;
    const slices = [];

    entries.slice(0, 8).forEach(([domain, data]) => {
        const sliceAngle = (data.totalTimeMs / total) * 2 * Math.PI;
        const color = data.type === 'work' ? '#10b981' :
            data.type === 'distraction' ? '#ef4444' : '#94a3b8';

        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.moveTo(centerX, centerY);
        ctx.arc(centerX, centerY, radius, currentAngle, currentAngle + sliceAngle);
        ctx.closePath();
        ctx.fill();

        slices.push({
            domain,
            timeMs: data.totalTimeMs,
            percentage: ((data.totalTimeMs / total) * 100).toFixed(1),
            startAngle: currentAngle,
            endAngle: currentAngle + sliceAngle
        });

        currentAngle += sliceAngle;
    });

    // Add hover tooltip
    canvas.onmousemove = (e) => {
        const rect = canvas.getBoundingClientRect();
        const x = e.clientX - rect.left;
        const y = e.clientY - rect.top;
        const dx = x - centerX;
        const dy = y - centerY;
        const distance = Math.sqrt(dx * dx + dy * dy);

        if (distance <= radius) {
            let angle = Math.atan2(dy, dx);
            angle = (angle + Math.PI / 2 + 2 * Math.PI) % (2 * Math.PI);

            const slice = slices.find(s => {
                let start = (s.startAngle + Math.PI / 2 + 2 * Math.PI) % (2 * Math.PI);
                let end = (s.endAngle + Math.PI / 2 + 2 * Math.PI) % (2 * Math.PI);
                if (end < start) end += 2 * Math.PI;
                if (angle < start) angle += 2 * Math.PI;
                return angle >= start && angle <= end;
            });

            if (slice) {
                const minutes = Math.floor(slice.timeMs / 60000);
                canvas.title = `${slice.domain}: ${minutes}m (${slice.percentage}%)`;
                canvas.style.cursor = 'pointer';
            } else {
                canvas.title = '';
                canvas.style.cursor = 'default';
            }
        } else {
            canvas.title = '';
            canvas.style.cursor = 'default';
        }
    };
}

function renderAllSites(stats) {
    const sorted = Object.entries(stats).sort((a, b) => b[1].totalTimeMs - a[1].totalTimeMs);
    const displayCount = showAllSites ? sorted.length : Math.min(10, sorted.length);

    if (sorted.length === 0) {
        allSitesList.innerHTML = '<li class="empty-state">No data yet...</li>';
        showAllSitesBtn.style.display = 'none';
        return;
    }

    allSitesList.innerHTML = '';
    sorted.slice(0, displayCount).forEach(([domain, data]) => {
        const li = document.createElement('li');
        const minutes = Math.floor(data.totalTimeMs / 60000);
        const isWork = data.type === 'work';
        const isDistraction = data.type === 'distraction';

        li.innerHTML = `
            <span class="domain-name" title="${domain}">${domain}</span>
            <div class="domain-controls">
                <span class="time-pill">${minutes}m</span>
                <span class="type-toggle ${isWork ? 'active' : ''}" title="Mark as Work" data-type="work">💼</span>
                <span class="type-toggle ${isDistraction ? 'active' : ''}" title="Mark as Distraction" data-type="distraction">🚫</span>
            </div>
        `;

        li.querySelectorAll('.type-toggle').forEach(toggle => {
            toggle.addEventListener('click', () => {
                chrome.runtime.sendMessage({
                    type: 'update_domain_type',
                    domain: domain,
                    category: toggle.dataset.type
                }, () => updateAnalytics());
            });
        });

        allSitesList.appendChild(li);
    });

    if (sorted.length > 10 && !showAllSites) {
        showAllSitesBtn.style.display = 'block';
        showAllSitesBtn.textContent = `Show All (${sorted.length - 10} more)`;
    } else {
        showAllSitesBtn.style.display = 'none';
    }
}

function updateSessions() {
    chrome.runtime.sendMessage({ type: 'get_sessions' }, (response) => {
        if (!response || !response.sessions || response.sessions.length === 0) {
            sessionList.innerHTML = '<li class="empty-state">No sessions yet...</li>';
            return;
        }

        sessionList.innerHTML = '';
        response.sessions.slice(-5).reverse().forEach(session => {
            const li = document.createElement('li');
            const duration = Math.floor(session.durationMs / 60000);
            const date = new Date(session.startedAt).toLocaleString();

            li.innerHTML = `
                <span class="domain-name">${getLevelName(session.level)} - ${duration}m</span>
                <span class="time-pill" style="font-size:10px;">${date}</span>
            `;
            sessionList.appendChild(li);
        });
    });
}

function updateTimer(startedAt) {
    if (!startedAt) return;
    const diff = Math.floor((Date.now() - startedAt) / 1000);
    const m = Math.floor(diff / 60).toString().padStart(2, '0');
    const s = (diff % 60).toString().padStart(2, '0');
    timerEl.textContent = `${m}:${s}`;
}

function getLevelName(level) {
    switch (level) {
        case 1: return 'Gentle';
        case 2: return 'Serious';
        default: return '';
    }
}

// Init
update();
setInterval(update, 1000);
