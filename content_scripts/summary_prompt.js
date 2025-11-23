// content_scripts/summary_prompt.js
// Floating UI that prompts user for summaries after spending time on a website
(function () {
    'use strict';

    let promptShown = false;
    let currentPromptElement = null;

    // Create modern floating prompt UI
    function createPromptUI(previousDomain) {
        // Don't show if already showing
        if (promptShown || currentPromptElement) return;

        const container = document.createElement('div');
        container.id = 'flow-summary-prompt';
        container.style.cssText = `
            position: fixed;
            bottom: 24px;
            right: 24px;
            width: 380px;
            max-width: calc(100vw - 48px);
            background: linear-gradient(135deg, rgba(99, 102, 241, 0.95) 0%, rgba(139, 92, 246, 0.95) 100%);
            backdrop-filter: blur(12px);
            border-radius: 16px;
            box-shadow: 0 8px 32px rgba(0, 0, 0, 0.3);
            padding: 20px;
            z-index: 999999;
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
            color: white;
            animation: slideIn 0.3s ease-out;
            border: 1px solid rgba(255, 255, 255, 0.2);
        `;

        container.innerHTML = `
            <style>
                @keyframes slideIn {
                    from {
                        transform: translateX(calc(100% + 24px));
                        opacity: 0;
                    }
                    to {
                        transform: translateX(0);
                        opacity: 1;
                    }
                }
                @keyframes slideOut {
                    from {
                        transform: translateX(0);
                        opacity: 1;
                    }
                    to {
                        transform: translateX(calc(100% + 24px));
                        opacity: 0;
                    }
                }
                #flow-summary-prompt .close-btn {
                    position: absolute;
                    top: 12px;
                    right: 12px;
                    width: 24px;
                    height: 24px;
                    border: none;
                    background: rgba(255, 255, 255, 0.2);
                    color: white;
                    border-radius: 50%;
                    cursor: pointer;
                    font-size: 16px;
                    line-height: 1;
                    transition: all 0.2s;
                }
                #flow-summary-prompt .close-btn:hover {
                    background: rgba(255, 255, 255, 0.3);
                    transform: scale(1.1);
                }
                #flow-summary-prompt .buttons {
                    display: flex;
                    gap: 8px;
                    margin-top: 16px;
                }
                #flow-summary-prompt button {
                    flex: 1;
                    padding: 10px 16px;
                    border: none;
                    border-radius: 8px;
                    font-size: 14px;
                    font-weight: 600;
                    cursor: pointer;
                    transition: all 0.2s;
                }
                #flow-summary-prompt .btn-yes {
                    background: white;
                    color: #6366f1;
                }
                #flow-summary-prompt .btn-yes:hover {
                    background: rgba(255, 255, 255, 0.9);
                    transform: translateY(-1px);
                }
                #flow-summary-prompt .btn-no {
                    background: rgba(255, 255, 255, 0.2);
                    color: white;
                }
                #flow-summary-prompt .btn-no:hover {
                    background: rgba(255, 255, 255, 0.3);
                }
                #flow-summary-prompt .summary-content {
                    margin-top: 16px;
                    padding: 16px;
                    background: rgba(0, 0, 0, 0.2);
                    border-radius: 8px;
                    max-height: 300px;
                    overflow-y: auto;
                    font-size: 14px;
                    line-height: 1.6;
                }
                #flow-summary-prompt .loading {
                    text-align: center;
                    padding: 20px;
                    font-size: 14px;
                }
                #flow-summary-prompt .spinner {
                    display: inline-block;
                    width: 20px;
                    height: 20px;
                    border: 3px solid rgba(255, 255, 255, 0.3);
                    border-top-color: white;
                    border-radius: 50%;
                    animation: spin 0.8s linear infinite;
                }
                @keyframes spin {
                    to { transform: rotate(360deg); }
                }
            </style>
            <button class="close-btn" id="flow-close-btn">×</button>
            <div class="content">
                <div style="font-size: 16px; font-weight: 600; margin-bottom: 8px;">
                    📝 Summary Available
                </div>
                <div style="font-size: 14px; opacity: 0.9; margin-bottom: 16px;">
                    Would you like a summary of <strong>${previousDomain}</strong>?
                </div>
                <div class="buttons">
                    <button class="btn-yes" id="flow-yes-btn">Yes, summarize</button>
                    <button class="btn-no" id="flow-no-btn">No, thanks</button>
                </div>
            </div>
        `;

        document.body.appendChild(container);
        currentPromptElement = container;
        promptShown = true;

        // Event listeners
        container.querySelector('#flow-close-btn').addEventListener('click', dismissPrompt);
        container.querySelector('#flow-no-btn').addEventListener('click', dismissPrompt);
        container.querySelector('#flow-yes-btn').addEventListener('click', () => generateSummary(previousDomain));

        // Auto-dismiss after 20 seconds
        setTimeout(() => {
            if (currentPromptElement) dismissPrompt();
        }, 20000);
    }

    function dismissPrompt() {
        if (!currentPromptElement) return;

        currentPromptElement.style.animation = 'slideOut 0.3s ease-in';
        setTimeout(() => {
            if (currentPromptElement && currentPromptElement.parentNode) {
                currentPromptElement.remove();
            }
            currentPromptElement = null;
            promptShown = false;
        }, 300);
    }

    async function generateSummary(previousDomain) {
        if (!currentPromptElement) return;

        const content = currentPromptElement.querySelector('.content');
        content.innerHTML = `
            <div class="loading">
                <div class="spinner"></div>
                <div style="margin-top: 12px;">Generating summary...</div>
            </div>
        `;

        try {
            const response = await chrome.runtime.sendMessage({
                type: 'generate_summary',
                domain: previousDomain
            });

            if (response && response.summary) {
                content.innerHTML = `
                    <div style="font-size: 16px; font-weight: 600; margin-bottom: 12px;">
                        📝 Summary of ${previousDomain}
                    </div>
                    <div class="summary-content">
                        ${response.summary}
                    </div>
                    <div style="margin-top: 12px; text-align: right;">
                        <button class="btn-no" id="flow-dismiss-btn" style="flex: none; padding: 8px 16px;">
                            Close
                        </button>
                    </div>
                `;
                content.querySelector('#flow-dismiss-btn').addEventListener('click', dismissPrompt);
            } else {
                content.innerHTML = `
                    <div style="text-align: center; padding: 20px;">
                        ⚠️ Could not generate summary
                        <div style="margin-top: 12px;">
                            <button class="btn-no" id="flow-dismiss-btn" style="flex: none; padding: 8px 16px;">
                                Close
                            </button>
                        </div>
                    </div>
                `;
                content.querySelector('#flow-dismiss-btn').addEventListener('click', dismissPrompt);
            }
        } catch (err) {
            console.error('Summary generation error:', err);
            content.innerHTML = `
                <div style="text-align: center; padding: 20px;">
                    ⚠️ Error generating summary
                    <div style="margin-top: 12px;">
                        <button class="btn-no" id="flow-dismiss-btn" style="flex: none; padding: 8px 16px;">
                            Close
                        </button>
                    </div>
                </div>
            `;
            content.querySelector('#flow-dismiss-btn').addEventListener('click', dismissPrompt);
        }
    }

    // Listen for messages from background script
    chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
        if (message.type === 'show_summary_prompt') {
            const previousDomain = message.previousDomain || 'the previous page';
            createPromptUI(previousDomain);
            sendResponse({ shown: true });
        }
    });

    console.log('Summary prompt script loaded');
})();
