import axios from 'axios';
import { format, isAfter, subHours } from 'date-fns';

const BASE_URL_FORECAST = 'https://api.open-meteo.com/v1/forecast';
const BASE_URL_MARINE = 'https://marine-api.open-meteo.com/v1/marine';

// BOM Station: Inner Dolphin Pylon / Melville Water (009091 / WMO 95620)
export const BOM_STATION_URL = 'https://www.bom.gov.au/products/IDW60901/IDW60901.95620.shtml';
export const BOM_STATION_NAME = 'BOM Melville Water';
export const BOM_STATION_COORDS = {
    latitude: -31.99,
    longitude: 115.83,
};

// Keep this as a reference or default, but functions will take overrides
export const DEFAULT_COORDS = {
    latitude: -32.01303172472861,
    longitude: 115.82947437392544,
};

const COMPASS_TO_DEGREES = {
    N: 0,
    NNE: 23,
    NE: 45,
    ENE: 68,
    E: 90,
    ESE: 113,
    SE: 135,
    SSE: 158,
    S: 180,
    SSW: 203,
    SW: 225,
    WSW: 248,
    W: 270,
    WNW: 293,
    NW: 315,
    NNW: 338,
};

const parse14DigitTimestamp = (raw, isUtc) => {
    if (typeof raw !== 'string' && typeof raw !== 'number') return null;
    const str = String(raw).trim();
    if (!/^\d{14}$/.test(str)) return null;

    const year = Number(str.slice(0, 4));
    const month = Number(str.slice(4, 6));
    const day = Number(str.slice(6, 8));
    const hour = Number(str.slice(8, 10));
    const minute = Number(str.slice(10, 12));
    const second = Number(str.slice(12, 14));

    if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59 || second > 59) {
        return null;
    }

    const date = isUtc
        ? new Date(Date.UTC(year, month - 1, day, hour, minute, second))
        : new Date(year, month - 1, day, hour, minute, second);

    return isNaN(date.getTime()) ? null : date;
};

/**
 * Parses BOM 14-digit timestamps (YYYYMMDDHHmmss), preferring UTC aifstime_utc.
 */
export const parseBomTimestamp = (aifstimeUtc, localDateTimeFull) => {
    return parse14DigitTimestamp(aifstimeUtc, true) || parse14DigitTimestamp(localDateTimeFull, false);
};

/**
 * Converts a 16-point BOM compass string (e.g. "E", "WSW") to degrees (0-359).
 */
export const compassToDegrees = (dir) => {
    if (typeof dir !== 'string') return null;
    const normalized = dir.trim().toUpperCase();
    if (!normalized || normalized === 'CALM' || normalized === '-') return null;
    return Object.prototype.hasOwnProperty.call(COMPASS_TO_DEGREES, normalized)
        ? COMPASS_TO_DEGREES[normalized]
        : null;
};

export const getWeatherForecast = async (lat = DEFAULT_COORDS.latitude, lon = DEFAULT_COORDS.longitude) => {
    try {
        const response = await axios.get(BASE_URL_FORECAST, {
            params: {
                latitude: lat,
                longitude: lon,
                hourly: 'wind_speed_10m,wind_direction_10m,wind_gusts_10m,temperature_2m',
                timezone: 'auto',
                past_days: 7,      // 7 days history (approx)
                forecast_days: 7,  // 7 days look ahead
                daily: 'sunrise,sunset', // Request daylight info
            },
        });
        return response.data;
    } catch (error) {
        console.error('Error fetching forecast:', error);
        throw error;
    }
};

export const getTideForecast = async (lat = DEFAULT_COORDS.latitude, lon = DEFAULT_COORDS.longitude) => {
    try {
        const response = await axios.get(BASE_URL_MARINE, {
            params: {
                latitude: lat,
                longitude: lon,
                hourly: 'sea_level_height_msl',
                timezone: 'auto',
                past_days: 1,
                forecast_days: 7,
            },
        });
        return response.data;
    } catch (error) {
        console.error('Error fetching tide data:', error);
        return null; // Return null gracefully so the UI can handle "no tide data"
    }
};

export const getActualWeather = async (lat = DEFAULT_COORDS.latitude, lon = DEFAULT_COORDS.longitude) => {
    // Only use BOM Inner Dolphin Pylon if coordinates are near Melville Water / Dolphin Pylon (~5km)
    const isMelvilleLocation =
        (Math.abs(lat - DEFAULT_COORDS.latitude) < 0.05 && Math.abs(lon - DEFAULT_COORDS.longitude) < 0.05) ||
        (Math.abs(lat - BOM_STATION_COORDS.latitude) < 0.05 && Math.abs(lon - BOM_STATION_COORDS.longitude) < 0.05);

    if (isMelvilleLocation) {
        try {
            const response = await axios.get('/api/bom', { timeout: 6000 });
            const observations = response.data?.observations?.data;

            if (Array.isArray(observations) && observations.length > 0) {
                // Map all observations with valid timestamps to a consistent format
                const historicalActuals = observations
                    .map(obs => {
                        const time = parseBomTimestamp(obs.aifstime_utc, obs.local_date_time_full);
                        if (!time) return null;
                        const rawDir = typeof obs.wind_dir === 'string' ? obs.wind_dir.trim() : null;
                        return {
                            time,
                            speed: obs.wind_spd_kmh ?? null,
                            gusts: obs.gust_kmh ?? null,
                            speedKt: obs.wind_spd_kt ?? null,
                            gustsKt: obs.gust_kt ?? null,
                            direction: compassToDegrees(rawDir),
                            directionText: rawDir && rawDir !== '-' ? rawDir : null,
                            temp: obs.air_temp ?? null,
                            localDateTimeLabel: obs.local_date_time || null,
                        };
                    })
                    .filter(Boolean);

                if (historicalActuals.length > 0) {
                    const latest = historicalActuals[0];
                    return {
                        ...latest,
                        source: 'bom',
                        sourceName: BOM_STATION_NAME,
                        sourceUrl: BOM_STATION_URL,
                        historical: historicalActuals,
                    };
                }
            }
        } catch (error) {
            // Graceful fallback to Open-Meteo
        }
    }

    // Fallback: Open-Meteo Current Weather
    try {
        const response = await axios.get(BASE_URL_FORECAST, {
            params: {
                latitude: lat,
                longitude: lon,
                current: 'wind_speed_10m,wind_direction_10m,wind_gusts_10m',
                timezone: 'auto',
            },
        });
        const current = response.data.current;
        const parsedTime = current.time ? new Date(current.time) : new Date();
        return {
            time: isNaN(parsedTime.getTime()) ? new Date() : parsedTime,
            speed: current.wind_speed_10m,
            direction: current.wind_direction_10m,
            gusts: current.wind_gusts_10m,
            speedKt: null,
            gustsKt: null,
            directionText: null,
            source: 'open-meteo',
            sourceName: 'Open-Meteo',
            sourceUrl: 'https://open-meteo.com/',
            historical: [],
        };
    } catch (e) {
        console.error(e);
        return null;
    }
};

export const processChartData = (data, tideData) => {
    if (!data || !data.hourly) return [];

    const { time, wind_speed_10m, wind_direction_10m, wind_gusts_10m } = data.hourly;
    const tideLevels = tideData?.hourly?.sea_level_height_msl || [];
    const now = new Date();

    return time.map((t, index) => {
        const date = new Date(t);
        const isFuture = isAfter(date, now);

        const prevT = index > 0 ? time[index - 1] : null;
        const isDayStart = index === 0 || format(date, 'yyyy-MM-dd') !== format(new Date(prevT), 'yyyy-MM-dd');

        return {
            index: index,
            time: date.getTime(),
            rawDate: date,
            label: format(date, 'HH:mm'),
            dayLabel: format(date, 'EEEE'),
            displayDate: format(date, 'MMM dd'),

            speed: wind_speed_10m[index],
            gusts: wind_gusts_10m[index],
            direction: wind_direction_10m[index],
            tide: tideLevels[index] !== undefined ? tideLevels[index] : null,

            isForecast: isFuture,
            isDayStart: isDayStart,
            isNoon: date.getHours() === 12,
        };
    });
};

export const processTodayChartData = (forecastData, actualData) => {
    if (!forecastData || forecastData.length === 0) return [];

    const now = new Date();
    const startOfToday = new Date(now);
    startOfToday.setHours(0, 0, 0, 0);

    const endOfToday = new Date(startOfToday);
    endOfToday.setDate(endOfToday.getDate() + 1);
    endOfToday.setHours(23, 59, 59, 999);

    const todayForecast = forecastData.filter(d => {
        const dDate = new Date(d.time);
        return dDate >= startOfToday && dDate <= endOfToday;
    });

    const historical = actualData?.historical || [];

    return todayForecast.map(f => {
        const fTime = f.time;
        const closestActual = historical.reduce((prev, curr) => {
            if (!prev) return curr;
            const prevDiff = Math.abs(new Date(prev.time).getTime() - fTime);
            const currDiff = Math.abs(new Date(curr.time).getTime() - fTime);
            return currDiff < prevDiff ? curr : prev;
        }, null);

        const hasActual = closestActual && Math.abs(new Date(closestActual.time).getTime() - fTime) < 45 * 60 * 1000;

        return {
            ...f,
            actualSpeed: hasActual ? closestActual.speed : null,
            actualGusts: hasActual ? closestActual.gusts : null,
            actualDirection: hasActual ? closestActual.direction : null,
        };
    });
};

const MAX_OBSERVED_MATCH_MS = 35 * 60 * 1000;

/**
 * Overlays BOM observed wind observations onto hourly forecast chart points.
 * Matches the closest observation within 35 minutes and preserves exact native units.
 */
export const mergeObservedIntoChartData = (chartPoints, observedHistory, unit = 'knots') => {
    if (!Array.isArray(chartPoints)) return [];

    const validObservations = Array.isArray(observedHistory)
        ? observedHistory
            .map(obs => {
                if (!obs || !obs.time) return null;
                const ms = obs.time instanceof Date ? obs.time.getTime() : new Date(obs.time).getTime();
                return isNaN(ms) ? null : { obs, ms };
            })
            .filter(Boolean)
        : [];

    if (validObservations.length === 0) {
        return chartPoints.map(p => ({
            ...p,
            observedSpeed: null,
            observedGusts: null,
            observedDirection: null,
            observedDirectionText: null,
        }));
    }

    const toDisplayValue = (kmhVal, ktVal) => {
        if (unit === 'knots') {
            if (ktVal != null) return ktVal;
            return kmhVal != null ? Number((kmhVal * 0.539957).toFixed(1)) : null;
        }
        return kmhVal != null ? Math.round(kmhVal) : null;
    };

    return chartPoints.map(p => {
        const pMs = typeof p.time === 'number' ? p.time : new Date(p.time).getTime();
        let best = null;
        let bestDiff = Infinity;

        if (!isNaN(pMs)) {
            for (const entry of validObservations) {
                const diff = Math.abs(entry.ms - pMs);
                if (diff <= MAX_OBSERVED_MATCH_MS && diff < bestDiff) {
                    best = entry.obs;
                    bestDiff = diff;
                }
            }
        }

        if (!best) {
            return {
                ...p,
                observedSpeed: null,
                observedGusts: null,
                observedDirection: null,
                observedDirectionText: null,
            };
        }

        return {
            ...p,
            observedSpeed: toDisplayValue(best.speed, best.speedKt),
            observedGusts: toDisplayValue(best.gusts, best.gustsKt),
            observedDirection: best.direction ?? null,
            observedDirectionText: best.directionText ?? null,
        };
    });
};
