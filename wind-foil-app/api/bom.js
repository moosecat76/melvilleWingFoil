/**
 * api/bom.js
 *
 * Vercel Serverless Function (& Vite dev middleware endpoint): /api/bom
 *
 * Proxies live weather observations for BOM Station 009091
 * (Inner Dolphin Pylon / Melville Water, WMO 95620) to avoid CORS
 * and HTTPS mixed-content issues in the browser.
 */
const BOM_OBSERVATIONS_URL = 'https://www.bom.gov.au/fwo/IDW60901/IDW60901.95620.json';

export default async function handler(req, res) {
    if (req.method !== 'GET') {
        res.setHeader('Allow', 'GET');
        return res.status(405).json({ error: 'Method not allowed' });
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 6000);

    try {
        const response = await fetch(BOM_OBSERVATIONS_URL, {
            method: 'GET',
            headers: {
                'User-Agent': 'Mozilla/5.0 (compatible; WindFoilApp/1.0)',
                'Accept': 'application/json',
            },
            signal: controller.signal,
        });

        if (!response.ok) {
            return res.status(502).json({
                error: 'Failed to fetch BOM observations',
                status: response.status,
            });
        }

        const data = await response.json();
        res.setHeader('Cache-Control', 'public, s-maxage=120, stale-while-revalidate=300');
        return res.status(200).json(data);
    } catch (err) {
        return res.status(502).json({
            error: 'Failed to fetch BOM observations',
            message: err?.name === 'AbortError' ? 'Upstream timeout' : err?.message,
        });
    } finally {
        clearTimeout(timeoutId);
    }
}
