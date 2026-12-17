import { describe, it, expect, vi, beforeEach } from 'vitest';
import axios from 'axios';
import {
    parseBomTimestamp,
    compassToDegrees,
    getActualWeather,
    mergeObservedIntoChartData,
    BOM_STATION_URL,
    BOM_STATION_NAME,
    DEFAULT_COORDS,
    BOM_STATION_COORDS,
} from '../weatherService';

vi.mock('axios');

describe('weatherService - BOM Inner Dolphin Pylon live wind', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    describe('parseBomTimestamp', () => {
        it('parses valid 14-digit UTC aifstime_utc accurately', () => {
            const d = parseBomTimestamp('20261217020000', '20261217100000');
            expect(d).toBeInstanceOf(Date);
            expect(d.toISOString()).toBe('2026-12-17T02:00:00.000Z');
        });

        it('falls back to local_date_time_full when aifstime_utc is missing', () => {
            const d = parseBomTimestamp(null, '20261217100000');
            expect(d).toBeInstanceOf(Date);
            expect(d.getFullYear()).toBe(2026);
            expect(d.getMonth()).toBe(11);
            expect(d.getDate()).toBe(17);
            expect(d.getHours()).toBe(10);
            expect(d.getMinutes()).toBe(0);
        });

        it('returns null for invalid or empty timestamps', () => {
            expect(parseBomTimestamp(null, null)).toBeNull();
            expect(parseBomTimestamp('invalid', '2026')).toBeNull();
            expect(parseBomTimestamp('20261399000000', null)).toBeNull();
        });
    });

    describe('compassToDegrees', () => {
        it('converts 16-point compass directions case-insensitively', () => {
            expect(compassToDegrees('N')).toBe(0);
            expect(compassToDegrees('E')).toBe(90);
            expect(compassToDegrees('ene')).toBe(68);
            expect(compassToDegrees('WSW')).toBe(248);
            expect(compassToDegrees('NNW')).toBe(338);
        });

        it('returns null for CALM, dash, or unknown strings', () => {
            expect(compassToDegrees('CALM')).toBeNull();
            expect(compassToDegrees('-')).toBeNull();
            expect(compassToDegrees('')).toBeNull();
            expect(compassToDegrees(null)).toBeNull();
            expect(compassToDegrees('XYZ')).toBeNull();
        });
    });

    describe('getActualWeather', () => {
        it('fetches /api/bom for Melville Waters and preserves exact native knots without drift', async () => {
            axios.get.mockResolvedValueOnce({
                data: {
                    observations: {
                        data: [
                            {
                                wmo: 95620,
                                name: 'Melville Water',
                                local_date_time: '17/10:00am',
                                local_date_time_full: '20261217100000',
                                aifstime_utc: '20261217020000',
                                wind_dir: 'E',
                                wind_spd_kmh: 19,
                                wind_spd_kt: 10,
                                gust_kmh: 26,
                                gust_kt: 14,
                                air_temp: null,
                            },
                            {
                                wmo: 95620,
                                name: 'Melville Water',
                                local_date_time: '17/09:30am',
                                local_date_time_full: '20261217093000',
                                aifstime_utc: '20261217013000',
                                wind_dir: 'ENE',
                                wind_spd_kmh: 15,
                                wind_spd_kt: 8,
                                gust_kmh: 22,
                                gust_kt: 12,
                                air_temp: null,
                            },
                        ],
                    },
                },
            });

            const result = await getActualWeather(DEFAULT_COORDS.latitude, DEFAULT_COORDS.longitude);

            expect(axios.get).toHaveBeenCalledWith('/api/bom', { timeout: 6000 });
            expect(result).not.toBeNull();
            expect(result.speedKt).toBe(10);
            expect(result.gustsKt).toBe(14);
            expect(result.speed).toBe(19);
            expect(result.gusts).toBe(26);
            expect(result.direction).toBe(90);
            expect(result.directionText).toBe('E');
            expect(result.source).toBe('bom');
            expect(result.sourceName).toBe(BOM_STATION_NAME);
            expect(result.sourceUrl).toBe(BOM_STATION_URL);
            expect(result.time.toISOString()).toBe('2026-12-17T02:00:00.000Z');
            expect(result.historical).toHaveLength(2);
        });

        it('matches Inner Dolphin Pylon coordinates directly as a Melville location', async () => {
            axios.get.mockResolvedValueOnce({
                data: {
                    observations: {
                        data: [
                            {
                                local_date_time_full: '20261217100000',
                                aifstime_utc: '20261217020000',
                                wind_dir: 'CALM',
                                wind_spd_kmh: 0,
                                wind_spd_kt: 0,
                                gust_kmh: 0,
                                gust_kt: 0,
                            },
                        ],
                    },
                },
            });

            const result = await getActualWeather(BOM_STATION_COORDS.latitude, BOM_STATION_COORDS.longitude);
            expect(axios.get).toHaveBeenCalledWith('/api/bom', { timeout: 6000 });
            expect(result.source).toBe('bom');
            expect(result.direction).toBeNull();
            expect(result.directionText).toBe('CALM');
        });

        it('falls back to Open-Meteo when /api/bom fails', async () => {
            axios.get
                .mockRejectedValueOnce(new Error('BOM unavailable'))
                .mockResolvedValueOnce({
                    data: {
                        current: {
                            time: '2026-12-17T10:15',
                            wind_speed_10m: 18.5,
                            wind_direction_10m: 95,
                            wind_gusts_10m: 25.0,
                        },
                    },
                });

            const result = await getActualWeather(DEFAULT_COORDS.latitude, DEFAULT_COORDS.longitude);

            expect(axios.get).toHaveBeenCalledTimes(2);
            expect(result.source).toBe('open-meteo');
            expect(result.sourceName).toBe('Open-Meteo');
            expect(result.speedKt).toBeNull();
            expect(result.gustsKt).toBeNull();
            expect(result.speed).toBe(18.5);
            expect(result.direction).toBe(95);
            expect(result.historical).toEqual([]);
        });

        it('uses Open-Meteo directly for non-Melville coordinates', async () => {
            axios.get.mockResolvedValueOnce({
                data: {
                    current: {
                        time: '2026-12-17T10:15',
                        wind_speed_10m: 22.0,
                        wind_direction_10m: 210,
                        wind_gusts_10m: 30.0,
                    },
                },
            });

            const result = await getActualWeather(-31.95, 115.75);

            expect(axios.get).toHaveBeenCalledTimes(1);
            expect(axios.get.mock.calls[0][0]).toContain('open-meteo.com');
            expect(result.source).toBe('open-meteo');
            expect(result.speedKt).toBeNull();
        });
    });

    describe('mergeObservedIntoChartData', () => {
        const basePoints = [
            { time: Date.UTC(2026, 11, 17, 1, 0, 0), chartSpeed: 8.5, chartGusts: 12.0 },
            { time: Date.UTC(2026, 11, 17, 2, 0, 0), chartSpeed: 9.0, chartGusts: 13.0 },
            { time: Date.UTC(2026, 11, 17, 3, 0, 0), chartSpeed: 11.0, chartGusts: 15.0 },
        ];

        const observed = [
            {
                time: new Date('2026-12-17T01:05:00Z'),
                speed: 15,
                gusts: 22,
                speedKt: 8,
                gustsKt: 12,
                direction: 68,
                directionText: 'ENE',
            },
            {
                time: new Date('2026-12-17T02:00:00Z'),
                speed: 19,
                gusts: 26,
                speedKt: 10,
                gustsKt: 14,
                direction: 90,
                directionText: 'E',
            },
        ];

        it('matches closest BOM observation within 35 minutes and preserves exact knots', () => {
            const merged = mergeObservedIntoChartData(basePoints, observed, 'knots');

            expect(merged[0].observedSpeed).toBe(8);
            expect(merged[0].observedGusts).toBe(12);
            expect(merged[0].observedDirection).toBe(68);
            expect(merged[0].observedDirectionText).toBe('ENE');

            expect(merged[1].observedSpeed).toBe(10);
            expect(merged[1].observedGusts).toBe(14);
            expect(merged[1].observedDirection).toBe(90);
            expect(merged[1].observedDirectionText).toBe('E');

            expect(merged[2].observedSpeed).toBeNull();
            expect(merged[2].observedGusts).toBeNull();
            expect(merged[2].observedDirection).toBeNull();
        });

        it('uses km/h values when unit is kmh', () => {
            const merged = mergeObservedIntoChartData(basePoints, observed, 'kmh');
            expect(merged[0].observedSpeed).toBe(15);
            expect(merged[0].observedGusts).toBe(22);
            expect(merged[1].observedSpeed).toBe(19);
            expect(merged[1].observedGusts).toBe(26);
            expect(merged[2].observedSpeed).toBeNull();
        });

        it('returns null observed fields when observedHistory is empty', () => {
            const merged = mergeObservedIntoChartData(basePoints, [], 'knots');
            expect(merged.every(p => p.observedSpeed === null && p.observedGusts === null)).toBe(true);
        });
    });
});
