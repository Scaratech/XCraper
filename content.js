chrome.runtime.onMessage.addListener((request, _sender, sendRes) => {
    if (request.action === 'collectMedia') {
        collectMedia().then(items => {
            sendRes({ items });
        }).catch(error => {
            sendRes({ error: error.message });
        });

        return true;
    }
});


async function collectMedia() {
    const items = [];
    const urls = new Set();
    let height = 0;
    let nncc = 0; // no new count checks
    const maxNncc = 5; // max no new countent checks

    function collectCurrent() {
        let found = 0;

        const images = document.querySelectorAll('img[src*="pbs.twimg.com/media"], img[src*="video_thumb"]');

        for (const img of images) {
            const media = extractor(img, 'image');

            if (media && !urls.has(media.url)) {
                urls.add(media.url);
                items.push(media);
                found++;
            }
        }

        const videos = document.querySelectorAll('video[poster*="pbs.twimg.com"], video[src*="video.twimg.com"]');

        for (const video of videos) {
            const media = extractor(video, 'video');

            if (media && !urls.has(media.url)) {
                urls.add(media.url);
                items.push(media);
                found++;
            }
        }

        const gifs = document.querySelectorAll('[data-testid="videoPlayer"], [data-testid="gifPlayer"]');

        for (const element of gifs) {
            const video = element.querySelector('video');
            const img = element.querySelector('img');

            if (video) {
                const media = extractor(video, 'gif');

                if (media && !urls.has(media.url)) {
                    urls.add(media.url);
                    items.push(media);
                    found++;
                }
            } else if (img) {
                const media = extractor(img, 'gif');

                if (media && !urls.has(media.url)) {
                    urls.add(media.url);
                    items.push(media);
                    found++;
                }
            }
        }

        return found;
    }

    collectCurrent();

    while (nncc < maxNncc) {
        const step = Math.min(window.innerHeight * 2, 2000);

        for (let i = 0; i < 3; i++) {
            window.scrollBy(0, step);
            await new Promise(resolve => setTimeout(resolve, 500));
        }

        window.scrollTo(0, document.documentElement.scrollHeight);
        await new Promise(resolve => setTimeout(resolve, 3000));

        const newHeight = document.documentElement.scrollHeight;

        if (newHeight === height) {
            nncc++;
        } else {
            nncc = 0;
            height = newHeight;
        }

        const newItems = collectCurrent();

        if (newItems === 0) {
            nncc++;
        }

        if (items.length === 0 && nncc >= 3) {
            break;
        }
    }

    return items;
}

function extractor(element, type) {
    try {
        const slugify = (value, fallback) => {
            if (!value) return fallback;

            return value
                .replace(/[^a-z0-9_-]/gi, '')
                .slice(-24) || fallback;
        };

        let url = '';
        let filename = '';
        let extension = 'jpg';

        let link = element.closest('article')?.querySelector('a[href*="/status/"]');

        if (!link) {
            link = element.closest('[data-testid="cellInnerDiv"]')?.querySelector('a[href*="/status/"]');
        }

        if (!link) {
            link = element.closest('div')?.querySelector('a[href*="/status/"]');
        }

        if (!link) {
            return null;
        }

        const href = link.href;
        const id = href.match(/\/status\/(\d+)/);

        if (!id) {
            return null;
        }

        const tweet = id[1];

        if (type === 'image') {
            const raw = element.currentSrc || element.src || element.getAttribute('src');

            if (!raw || !raw.includes('pbs.twimg.com')) {
                return null;
            }

            const urlObj = new URL(raw, window.location.href);
            const base = `${urlObj.origin}${urlObj.pathname}`;
            extension = (urlObj.searchParams.get('format') || base.match(/\.(\w+)$/)?.[1] || 'jpg').toLowerCase();

            if (extension === 'jpeg') extension = 'jpg';

            url = `${base}?format=${extension}&name=orig`;

            const slug = slugify(urlObj.pathname.split('/').pop()?.replace(/\.[^/.]+$/, ''), `img${Math.random().toString(36).slice(-4)}`);
            filename = `${tweet}_${slug}.${extension}`;

            return {
                id: `${tweet}_image_${slug}`,
                tweet,
                url,
                filename,
                type: 'image'
            };
        }

        const candidates = [
            element.currentSrc,
            element.src,
            element.getAttribute?.('src'),
            element.poster,
            ...Array.from(element.querySelectorAll?.('source') || [], source => source.src)
        ].filter(Boolean);

        const media = candidates.find(src => src.startsWith('http') || src.startsWith('https'));

        if (!media || media.startsWith('blob:')) {
            return null;
        }

        const mediaObj = new URL(media, window.location.href);
        const base = `${mediaObj.origin}${mediaObj.pathname}`;
        extension = (base.match(/\.(mp4|gif|jpg|png|webp)/i)?.[1] || (type === 'gif' ? 'mp4' : 'mp4')).toLowerCase();

        if (extension === 'gifv') extension = 'mp4';
        if (extension === 'm3u8') extension = 'mp4';

        url = `${base}${mediaObj.search}`;

        const slug = slugify(mediaObj.pathname.split('/').pop()?.replace(/\.[^/.]+$/, ''), `media${Math.random().toString(36).slice(-4)}`);
        filename = `${tweet}_${slug}.${extension}`;

        return {
            id: `${tweet}_${type}_${slug}`,
            tweet,
            url,
            filename,
            type
        };
    } catch (err) {
        console.error('Error extracting media:', err);
        return null;
    }
}
