const elements = {
    button: document.getElementById('download'),
    status: document.getElementById('status')
};


function setStatus(message) {
    elements.status.textContent = message;
}

async function execute(tabId) {
    try {
        await chrome.scripting.executeScript({
            target: { tabId },
            files: ['content.js']
        });
    } catch (error) {
        console.warn('Content script injection failed:', error);
    }
}

async function fallback(tabId) {
    try {
        return await collectMedia(tabId);
    } catch (err) {
        if (/Receiving end does not exist/i.test(err.message)) {
            await execute(tabId);
            return await collectMedia(tabId);
        }

        throw err;
    }
}

elements.button.addEventListener('click', async () => {
    elements.button.disabled = true;
    elements.button.textContent = 'Working…';
    setStatus('Scraping media... (this does take a while)');

    try {
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

        if (!tab || !tab.url) {
            throw new Error('Could not read the active tab, try again after focusing the X tab');
        }

        if (!tab.url.includes('x.com')) {
            throw new Error('This only works on x.com media pages');
        }

        if (!tab.url.includes('/media')) {
            const match = tab.url.match(/(?:x\.com)\/([^\/]+)/);
            const hint = match ? `Go to ${match[0]}/media and try again` : 'Open a user\'s media tab first';

            throw new Error(hint);
        }

        const userRegex = tab.url.match(/(?:x\.com)\/([^\/]+)\/media/);
        const username = userRegex ? userRegex[1] : 'x-user';
        const items = await fallback(tab.id);

        if (!items || items.length === 0) {
            throw new Error('No media found yet, scroll the feed once and try again');
        }

        const result = await downloader(items, username);
        setStatus(`Downloaded ${result.successful} files to ${username}.zip`);

    } catch (err) {
        console.error(err);
        setStatus(err.message);
    } finally {
        elements.button.disabled = false;
        elements.button.textContent = 'Download media';
    }
});

async function collectMedia(tabId) {
    return new Promise((resolve, reject) => {
        chrome.tabs.sendMessage(tabId, {
            action: 'collectMedia'
        }, (res) => {
            if (chrome.runtime.lastError) {
                reject(new Error(chrome.runtime.lastError.message));
            } else if (res.error) {
                reject(new Error(res.error));
            } else {
                resolve(res.items || []);
            }
        });
    });
}

async function downloader(items, username) {
    if (typeof JSZip === 'undefined') {
        await loadScript(chrome.runtime.getURL('lib/jszip.min.js'));
    }

    const zip = new JSZip();
    let completed = 0;
    let successful = 0;
    const failed = [];

    for (const item of items) {
        let attempts = 0;
        const maxAttempts = 3;
        let success = false;

        while (attempts < maxAttempts && !success) {
            try {
                attempts++;
                const response = await fetch(item.url, {
                    headers: {
                        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
                    }
                });

                if (!response.ok) {
                    throw new Error(`HTTP ${response.status}: ${response.statusText}`);
                }

                const blob = await response.blob();

                if (blob.size < 100) {
                    throw new Error('Download is too small, likely not media');
                }

                zip.file(item.filename, blob);

                successful++;
                success = true;
            } catch (err) {
                console.error(`Attempt ${attempts} failed for ${item.url}:`, err);

                if (attempts === maxAttempts) {
                    failed.push({ item, error: err.message });
                } else {
                    await new Promise(resolve => setTimeout(resolve, 1000 * attempts));
                }
            }
        }

        completed++;
    }

    if (successful === 0) {
        throw new Error('Failed to download any media, try again');
    }

    const blob = await zip.generateAsync({
        type: 'blob',
        compression: 'DEFLATE',
        compressionOptions: {
            level: 6
        }
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');

    a.href = url;
    a.download = `${username}.zip`;

    document.body.appendChild(a);
    a.click();

    document.body.removeChild(a);
    URL.revokeObjectURL(url);

    return { successful, failed: failed.length };
}

function loadScript(src) {
    return new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = src;

        script.onload = resolve;
        script.onerror = reject;

        document.head.appendChild(script);
    });
}
