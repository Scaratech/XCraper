chrome.runtime.onMessage.addListener((request, _sender, sendRes) => {
    if (request.action === 'download') {
        chrome.downloads.download({
            url: request.url,
            filename: request.filename,
            saveAs: false
        }, (id) => {
            if (chrome.runtime.lastError) {
                sendRes({ error: chrome.runtime.lastError.message });
            } else {
                sendRes({ success: true, id });
            }
        });

        return true;
    }
});
