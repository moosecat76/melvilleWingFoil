import React, { useState, useEffect } from 'react';
import { format } from 'date-fns';
import { Wind, Navigation, Calendar, ThumbsUp, ThumbsDown, ArrowUp, AlertTriangle, Anchor, Waves, ExternalLink } from 'lucide-react';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Area, ComposedChart, ReferenceLine, ReferenceArea, Label, Customized } from 'recharts';
import { getWeatherForecast, getTideForecast, getActualWeather, processChartData, processTodayChartData } from '../services/weatherService';
import { getWindRating, getGearRecommendation } from '../services/recommendationService';
import { useLocation } from '../context/LocationContext';
import { useAuth } from '../context/AuthContext';
import { saveUserGear } from '../services/dbService';

import MapComponent from './MapComponent';
import GearSelector from './GearSelector';
import LocationManager from './LocationManager';
import Journal from './Journal';
import BestTime from './BestTime';
import TodayForecastChart from './TodayForecastChart';
import { exportData, importData } from '../services/storageService';
import { initiateGoogleFitAuth, handleGoogleFitCallback, getGoogleFitUserAsync, disconnectGoogleFit } from '../services/googleFitService';
import { Download, Upload, Database, Wifi } from 'lucide-react';

const CustomArrowDot = (props) => {
    const { cx, cy, payload, index, getWindRating, idealWindDirection } = props;
    if (index % 3 !== 0) return null;

    const rating = getWindRating(payload.speed, payload.direction, idealWindDirection);

    return (
        <svg x={cx - 10} y={cy - 10} width={20} height={20} style={{ overflow: 'visible' }}>
            <line
                x1="10" y1="10" x2="10" y2="-5"
                stroke={rating.color}
                strokeWidth="2"
                transform={`rotate(${payload.direction + 180} 10 10)`}
            />
            <polygon
                points="10,-8 6,0 14,0"
                fill={rating.color}
                transform={`rotate(${payload.direction + 180} 10 10)`}
            />
        </svg>
    );
};

const Dashboard = () => {
    const { currentLocation } = useLocation();
    const { user, loading: authLoading } = useAuth();
    const [googleFitUser, setGoogleFitUser] = useState(null);
    const [gfitAuthLoading, setGfitAuthLoading] = useState(false);

    const [data, setData] = useState([]);
    const [todayData, setTodayData] = useState([]);
    const [daily, setDaily] = useState(null);
    const [current, setCurrent] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);

    // Gear State
    const [userGear, setUserGear] = useState([]);
    useEffect(() => {
        if (authLoading) return;
        const fetchGear = async () => {
            if (user?.uid) {
                const { getUserGear } = await import('../services/dbService');
                const gear = await getUserGear(user.uid);
                setUserGear(gear);
            } else {
                setUserGear(JSON.parse(localStorage.getItem('melvill_user_gear') || '[]'));
            }
        };
        fetchGear();
    }, [user?.uid, authLoading]);

    const handleSaveGear = async (items) => {
        setUserGear(items);
        if (user?.uid) {
            await saveUserGear(user.uid, items);
        } else {
            localStorage.setItem('melvill_user_gear', JSON.stringify(items));
        }
    };

    const [showGearSelector, setShowGearSelector] = useState(false);
    // User requested consistency, default to knots.
    const [unit, setUnit] = useState('knots');

    useEffect(() => {
        const fetchData = async () => {
            try {
                setLoading(true);
                setError(null);

                const rawData = await getWeatherForecast(currentLocation.latitude, currentLocation.longitude);
                const tideData = await getTideForecast(currentLocation.latitude, currentLocation.longitude);
                const actualWeather = await getActualWeather(currentLocation.latitude, currentLocation.longitude);

                // Pass tideData to helper
                const processed = processChartData(rawData, tideData);
                setData(processed);
                setDaily(rawData.daily);

                if (actualWeather) {
                    const parsedActualTime = actualWeather.time instanceof Date
                        ? actualWeather.time
                        : new Date(actualWeather.time);
                    const hasValidTime = !isNaN(parsedActualTime.getTime());
                    const diffHours = hasValidTime ? Math.abs(Date.now() - parsedActualTime.getTime()) / 36e5 : Infinity;
                    if (diffHours < 3) {
                        setCurrent({
                            ...actualWeather,
                            isActual: actualWeather.source === 'bom',
                            tide: processed[0]?.tide
                        }); // Try to grab tide
                    } else {
                        setCurrent(processed.find(p => Math.abs(p.rawDate - new Date()) < 36e5) || processed[0]);
                    }
                } else {
                    const now = new Date();
                    if (processed && processed.length > 0) {
                        const closest = processed.reduce((prev, curr) => {
                            return (Math.abs(curr.rawDate - now) < Math.abs(prev.rawDate - now) ? curr : prev);
                        });
                        setCurrent(closest);
                    }
                }

                // Process today's data using the new helper
                const rawActualForToday = actualWeather ? actualWeather : { historical: [] };
                const processedToday = processTodayChartData(processed, rawActualForToday);
                setTodayData(processedToday);
            } catch (err) {
                console.error(err);
                setError('Failed to load weather data.');
            } finally {
                setLoading(false);
            }
        };

        fetchData();
        fetchData();
    }, [currentLocation]);

    // ── Check Google Health connection status on mount ──
    useEffect(() => {
        if (authLoading) return;
        getGoogleFitUserAsync(user?.uid).then(setGoogleFitUser);
    }, [user?.uid, authLoading]);

    // ── Handle Google Health OAuth callback (?state=googlefit&code=...) ──
    useEffect(() => {
        if (authLoading) return;
        const params = new URLSearchParams(window.location.search);
        const code  = params.get('code');
        const state = params.get('state');
        if (code && state === 'googlefit') {
            window.history.replaceState({}, document.title, window.location.pathname);
            setGfitAuthLoading(true);
            handleGoogleFitCallback(code, user?.uid)
                .then((profile) => {
                    setGoogleFitUser(profile);
                    alert(`Google Health connected as ${profile.email || 'your account'}!`);
                })
                .catch((e) => {
                    console.error('[Dashboard] Google Health callback error:', e);
                    alert('Google Health connection failed: ' + e.message);
                })
                .finally(() => setGfitAuthLoading(false));
        }
    }, [user?.uid, authLoading]);

    const handleImport = async (e) => {
        const file = e.target.files[0];
        if (!file) return;
        try {
            setLoading(true);
            const result = await importData(file);
            console.log('--- DB IMPORT DIAGNOSTIC ---');
            console.log('Result Data Keys:', result.data ? Object.keys(result.data) : 'none');
            console.log('User UID:', user?.uid);

            if (user?.uid && result.data) {
                console.log('Starting Cloud Restore...');
                const { restoreBackupToFirestore } = await import('../services/dbService');
                await restoreBackupToFirestore(user.uid, result.data);
                console.log('Cloud Restore Finished');
            } else {
                console.log('Skipping Cloud Restore, user not logged in or missing data');
            }
            alert(`Successfully restored! Reloading...`);
            window.location.reload();
        } catch (err) {
            setLoading(false);
            alert('Failed to import data: ' + err.message);
        }
    };

    const formatSpeed = (val) => {
        if (val == null) return '-';
        if (unit === 'knots') return (val * 0.539957).toFixed(1);
        return Math.round(val);
    };

    if (loading) return <div className="app-container" style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '100vh' }}>Loading Forecast for {currentLocation.name}...</div>;
    if (error) return <div className="app-container">Error: {error}</div>;

    // Pass idealWindDirection
    const currentRating = current ? getWindRating(current.speed, current.direction, currentLocation.idealWindDirection) : { label: '-', color: 'grey', rating: 0 };
    const gear = getGearRecommendation(current?.speed, userGear);

    const getDisplayedWind = (kmhVal, ktVal) => {
        if (unit === 'knots' && ktVal != null) return String(ktVal);
        if (unit === 'kmh' && current?.source === 'bom' && kmhVal != null) return String(Math.round(kmhVal));
        return formatSpeed(kmhVal);
    };

    const displayedSpeed = getDisplayedWind(current?.speed, current?.speedKt);
    const displayedGusts = getDisplayedWind(current?.gusts, current?.gustsKt);
    const unitLabel = unit === 'knots' ? 'kts' : 'km/h';

    const currentObservedTime = (() => {
        if (!current?.time) return null;
        const d = current.time instanceof Date ? current.time : new Date(current.time);
        return isNaN(d.getTime()) ? null : format(d, 'h:mm a');
    })();

    const chartData = data.map(d => {
        const s = (unit === 'knots' ? (d.speed || 0) * 0.539957 : (d.speed || 0));
        const g = (unit === 'knots' ? (d.gusts || 0) * 0.539957 : (d.gusts || 0));
        return {
            ...d,
            chartSpeed: Number(s.toFixed(1)),
            chartGusts: Number(g.toFixed(1))
        };
    });

    const todayChartData = todayData.map(d => {
        const s = (unit === 'knots' ? (d.speed || 0) * 0.539957 : (d.speed || 0));
        const g = (unit === 'knots' ? (d.gusts || 0) * 0.539957 : (d.gusts || 0));
        const aS = (unit === 'knots' ? (d.actualSpeed || 0) * 0.539957 : (d.actualSpeed || 0));
        const aG = (unit === 'knots' ? (d.actualGusts || 0) * 0.539957 : (d.actualGusts || 0));
        return {
            ...d,
            chartSpeed: Number(s.toFixed(1)),
            chartGusts: Number(g.toFixed(1)),
            actualSpeed: d.actualSpeed != null ? Number(aS.toFixed(1)) : null,
            actualGusts: d.actualGusts != null ? Number(aG.toFixed(1)) : null,
        }
    });

    console.log('Chart Data Ready:', chartData.length, 'points');

    const getRatingIcon = (ratingVal) => {
        if (ratingVal <= 1) return <ThumbsDown />;
        return <ThumbsUp />;
    };

    return (
        <div className="app-container">
            <header style={{ marginBottom: '2rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
                <div>
                    <h1 className="text-gradient" style={{ margin: 0, fontSize: '2.5rem', fontWeight: 800 }}>
                        Wind Foil App
                    </h1>
                    <p style={{ color: 'var(--text-secondary)', marginTop: '0.5rem', display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <Navigation size={16} /> {currentLocation.name}
                    </p>
                </div>

                <div style={{ display: 'flex', gap: '1rem', alignItems: 'center' }}>
                    <div className="unit-toggle">
                        <button className={unit === 'kmh' ? 'active' : ''} onClick={() => setUnit('kmh')}>km/h</button>
                        <button className={unit === 'knots' ? 'active' : ''} onClick={() => setUnit('knots')}>knots</button>
                    </div>
                </div>
            </header>

            <main style={{ display: 'grid', gap: '2rem' }}>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '2rem', alignItems: 'start' }}>
                    <LocationManager />
                    <BestTime
                        forecastHourly={data}
                        userGear={userGear}
                        idealWindDirection={currentLocation.idealWindDirection}
                        daily={daily}
                        unit={unit}
                        locationId={currentLocation.id}
                        locationName={currentLocation.name}
                        currentTide={current?.tide}
                    />
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '2rem' }}>
                    {/* Current Conditions */}
                    <div className="glass-panel" style={{ padding: '2rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <div>
                            <h2 className="card-title">Current Wind</h2>
                            <div style={{ display: 'flex', alignItems: 'baseline', gap: '0.5rem' }}>
                                <span className="metric-value">{displayedSpeed}</span>
                                <span className="metric-label">{unitLabel}</span>
                                {current?.isActual ? (
                                    <a
                                        href={current.sourceUrl || 'https://www.bom.gov.au/products/IDW60901/IDW60901.95620.shtml'}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        title="View official BOM observations for Melville Water (Inner Dolphin Pylon)"
                                        style={{
                                            fontSize: '0.75rem',
                                            color: 'var(--status-success)',
                                            fontWeight: 600,
                                            border: '1px solid var(--status-success)',
                                            padding: '2px 6px',
                                            borderRadius: '4px',
                                            textDecoration: 'none',
                                            display: 'inline-flex',
                                            alignItems: 'center',
                                            gap: '4px',
                                        }}
                                    >
                                        LIVE <ExternalLink size={11} />
                                    </a>
                                ) : current?.source === 'open-meteo' && current?.sourceUrl ? (
                                    <a
                                        href={current.sourceUrl}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        title="Modeled wind from Open-Meteo"
                                        style={{
                                            fontSize: '0.7rem',
                                            color: 'var(--text-secondary)',
                                            fontWeight: 600,
                                            border: '1px solid var(--border-color)',
                                            padding: '2px 6px',
                                            borderRadius: '4px',
                                            textDecoration: 'none',
                                            display: 'inline-flex',
                                            alignItems: 'center',
                                            gap: '4px',
                                        }}
                                    >
                                        MODEL <ExternalLink size={10} />
                                    </a>
                                ) : null}
                            </div>
                            <div style={{ marginTop: '0.25rem', color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
                                Gusts: <span style={{ color: 'var(--text-primary)' }}>{displayedGusts}</span> {unitLabel}
                            </div>
                            {currentObservedTime && (
                                <div style={{ marginTop: '0.35rem', color: 'var(--text-secondary)', fontSize: '0.78rem' }}>
                                    {current?.isActual ? 'Observed' : 'Updated'} {currentObservedTime}
                                    {current?.sourceName ? ` · ${current.sourceName}` : ''}
                                </div>
                            )}
                        </div>
                        <div style={{ textAlign: 'right', display: 'flex', flexDirection: 'column', alignItems: 'end', gap: '0.5rem' }}>
                            <div style={{
                                position: 'relative', width: '60px', height: '60px', border: '2px solid var(--border-color)', borderRadius: '50%',
                                display: 'flex', justifyContent: 'center', alignItems: 'center', background: 'var(--bg-secondary)'
                            }}>
                                {current?.direction != null ? (
                                    <div className="wind-compass" style={{ transform: `rotate(${current.direction + 180}deg)` }}>
                                        <ArrowUp size={32} color="var(--accent-primary)" />
                                    </div>
                                ) : (
                                    <span style={{ fontSize: '0.7rem', color: 'var(--text-secondary)', fontWeight: 600 }}>
                                        {current?.directionText || '-'}
                                    </span>
                                )}
                                <span style={{
                                    position: 'absolute',
                                    bottom: '-25px',
                                    left: '50%',
                                    transform: 'translateX(-50%)',
                                    fontSize: '0.75rem',
                                    color: 'var(--text-secondary)',
                                    whiteSpace: 'nowrap',
                                }}>
                                    {current?.direction != null
                                        ? `${current.direction}°${current.directionText ? ` (${current.directionText})` : ''}`
                                        : (current?.directionText || '-')}
                                </span>
                            </div>
                        </div>
                    </div>

                    {/* Status & Gear */}
                    <div className="glass-panel" style={{ padding: '2rem' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'start' }}>
                            <div>
                                <h3 className="card-title">Forecast Status</h3>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginTop: '0.5rem' }}>
                                    <div style={{ color: currentRating.color }}>{React.cloneElement(getRatingIcon(currentRating.rating), { size: 32 })}</div>
                                    <span style={{ fontSize: '1.5rem', fontWeight: 700, color: currentRating.color }}>{currentRating.label}</span>
                                </div>
                            </div>
                        </div>

                        {current?.speed > 35 && (
                            <div className="alert-banner">
                                <AlertTriangle size={18} />
                                <span>High wind warning! Check conditions.</span>
                            </div>
                        )}

                        <div style={{ marginTop: '1.5rem', paddingTop: '1rem', borderTop: '1px solid var(--border-color)', display: 'flex', gap: '1rem', alignItems: 'center' }}>
                            <Anchor size={24} color="var(--accent-primary)" />
                            <div style={{ flex: 1 }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                    <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Recommended Gear</div>
                                    <button
                                        onClick={() => setShowGearSelector(!showGearSelector)}
                                        style={{ fontSize: '0.75rem', color: 'var(--accent-primary)', background: 'none', border: '1px solid var(--accent-primary)', borderRadius: '4px', padding: '2px 6px', cursor: 'pointer' }}
                                    >
                                        {userGear.length > 0 ? 'Edit Quiver' : 'Add My Gear'}
                                    </button>
                                </div>
                                {showGearSelector ? (
                                    <div style={{ marginTop: '1rem' }}>
                                        <GearSelector
                                            currentGear={userGear}
                                            onSave={handleSaveGear}
                                            onClose={() => setShowGearSelector(false)}
                                        />
                                    </div>
                                ) : (
                                    <>
                                        <div style={{ fontWeight: 600, fontSize: '1.1rem', color: 'var(--text-primary)', marginTop: '0.25rem' }}>{gear.text}</div>
                                        <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>{gear.sub || '(Add gear to personalize)'}</div>
                                    </>
                                )}
                            </div>
                        </div>

                        {/* Tides Card */}
                        <div className="glass-panel" style={{ padding: '2rem' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '0.5rem' }}>
                                <Waves size={24} color="var(--accent-primary)" />
                                <h3 className="card-title" style={{ margin: 0 }}>Tide Info</h3>
                            </div>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'end' }}>
                                <div>
                                    <div style={{ fontSize: '0.9rem', color: 'var(--text-secondary)' }}>Current Level</div>
                                    <div style={{ fontSize: '1.5rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                                        {current?.tide ? `${current.tide.toFixed(2)} m` : '-'}
                                    </div>
                                </div>
                                {current?.tide < 0.6 && (
                                    <span style={{ color: 'var(--status-warning)', fontWeight: 600, fontSize: '0.9rem' }}>Low Tide Alert!</span>
                                )}
                            </div>
                        </div>
                    </div>
                </div>

                {/* Feature 2: Journal */}
                <Journal
                    weatherData={data}
                    userGear={userGear}
                    onAddGear={() => {
                        setShowGearSelector(true);
                        // Optional: Scroll to top or give visual feedback?
                        // For now just opening the selector which is high up on the page.
                    }}
                />

                {/* Today's Forecast vs Actual */}
                <TodayForecastChart data={todayChartData} unitLabel={unitLabel} />

                {/* Main Chart */}
                <div className="glass-panel" style={{ padding: '2rem', height: '400px' }}>
                    <h3 className="card-title">7-Day Forecast (Arrows show direction)</h3>
                    <ResponsiveContainer width="100%" height="100%">
                        {/* Use chartData which has converted units */}
                        <ComposedChart data={chartData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                            <defs>
                                <linearGradient id="colorSpeed" x1="0" y1="0" x2="0" y2="1">
                                    <stop offset="5%" stopColor="var(--accent-primary)" stopOpacity={0.3} />
                                    <stop offset="95%" stopColor="var(--accent-primary)" stopOpacity={0} />
                                </linearGradient>
                            </defs>
                            <CartesianGrid strokeDasharray="3 3" opacity={0.1} vertical={false} />

                            <XAxis
                                dataKey="time"
                                stroke="var(--text-secondary)"
                                fontSize={12}
                                tickMargin={10}
                                minTickGap={60}
                                tickFormatter={(val) => {
                                    const d = new Date(val);
                                    return format(d, 'EEE HH:mm');
                                }}
                            />

                            <YAxis
                                yAxisId="wind"
                                stroke="var(--text-secondary)"
                                fontSize={12}
                                domain={[0, 'auto']}
                                allowDecimals={false} // Force integers for clean scale
                                label={{
                                    value: `Speed (${unitLabel})`,
                                    angle: -90,
                                    position: 'insideLeft',
                                    style: { textAnchor: 'middle', fill: 'var(--text-secondary)' }
                                }}
                            />
                            <YAxis
                                yAxisId="tide"
                                orientation="right"
                                stroke="var(--accent-primary)"
                                fontSize={12}
                                domain={['auto', 'auto']}
                                hide={false}
                                tickFormatter={(val) => `${val}m`}
                            />

                            <Tooltip
                                content={({ active, payload, label }) => {
                                    if (active && payload && payload.length) {
                                        const data = payload[0].payload;
                                        return (
                                            <div style={{ backgroundColor: 'var(--bg-secondary)', border: '1px solid var(--border-color)', padding: '10px', borderRadius: '8px' }}>
                                                <p style={{ color: 'var(--accent-primary)', marginBottom: '5px', fontWeight: 600 }}>{data.displayDate} {data.label}</p>
                                                <p style={{ color: 'var(--text-primary)', margin: 0 }}>
                                                    Speed: <strong>{data.chartSpeed}</strong> {unitLabel}
                                                </p>
                                                <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', margin: 0 }}>
                                                    Gusts: {data.chartGusts} {unitLabel}
                                                </p>
                                                <div style={{ display: 'flex', alignItems: 'center', gap: '5px', marginTop: '5px', color: 'var(--text-secondary)' }}>
                                                    Direction: {data.direction}°
                                                    <ArrowUp size={14} style={{ transform: `rotate(${data.direction + 180}deg)` }} />
                                                </div>
                                            </div>
                                        );
                                    }
                                    return null;
                                }}
                            />

                            {/* Day Separators - Vertical Grid Lines at Midnight */}
                            {/* Day Separators & Labels */}
                            {chartData.map((d) => {
                                const hour = d.rawDate.getHours();
                                // Vertical Line at Midnight
                                if (hour === 0) {
                                    return (
                                        <ReferenceLine
                                            key={`line-${d.time}`}
                                            x={d.time}
                                            stroke="var(--border-color)"
                                            strokeOpacity={0.5}
                                            strokeDasharray="3 3"
                                        />
                                    );
                                }
                                // Label at Noon in the middle of the day slot
                                if (hour === 12) {
                                    return (
                                        <ReferenceLine
                                            key={`label-${d.time}`}
                                            x={d.time}
                                            stroke="none"
                                            label={{
                                                value: d.rawDate.toLocaleDateString('en-US', { weekday: 'long' }),
                                                position: 'insideTop',
                                                fill: 'var(--text-secondary)',
                                                fontSize: 12,
                                                fontWeight: 600,
                                            }}
                                        />
                                    );
                                }
                                return null;
                            })}

                            {/* NOW Indicator - Find closest chart time to current time/actuals */}
                            {(() => {
                                const nowTarget = current?.time ? new Date(current.time) : new Date();
                                const closest = chartData.reduce((prev, curr) =>
                                    Math.abs(curr.rawDate - nowTarget) < Math.abs(prev.rawDate - nowTarget) ? curr : prev
                                    , chartData[0]);

                                return closest ? (
                                    <ReferenceLine x={closest.time} stroke="#ff4757" strokeDasharray="5 5" strokeWidth={2} isFront>
                                        <Label value="NOW" position="insideTop" offset={25} fill="#ff4757" fontSize={12} fontWeight="bold" />
                                    </ReferenceLine>
                                ) : null;
                            })()}

                            <Area
                                type="monotone"
                                dataKey="chartSpeed"
                                name="speed"
                                stroke="var(--accent-primary)"
                                fillOpacity={1}
                                fill="url(#colorSpeed)"
                                strokeWidth={2}
                                dot={<CustomArrowDot getWindRating={getWindRating} idealWindDirection={currentLocation.idealWindDirection} />}
                            />
                            <Line
                                yAxisId="tide"
                                type="monotone"
                                dataKey="tide"
                                name="Tide Height"
                                stroke="#60a5fa"
                                strokeWidth={2}
                                dot={false}
                                strokeDasharray="5 5"
                                opacity={0.6}
                            />

                        </ComposedChart>
                    </ResponsiveContainer>
                </div>

                <div className="glass-panel" style={{ padding: '2rem' }}>
                    <h3 className="card-title">Launch Location</h3>
                    <MapComponent lat={currentLocation.latitude} lng={currentLocation.longitude} name={currentLocation.name} windDirection={current?.direction} />
                </div>

                {/* Data Management Section */}
                <div className="glass-panel" style={{ padding: '2rem' }}>
                    <h3 className="card-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <Database size={20} /> Data & Settings
                    </h3>
                    <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap', marginTop: '1rem' }}>
                        <button onClick={() => exportData(user?.uid)} className="btn-secondary" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <Download size={16} /> Export Data
                        </button>
                        <div style={{ position: 'relative' }}>
                            <button className="btn-secondary" style={{ display: 'flex', alignItems: 'center', gap: '8px' }} onClick={() => document.getElementById('import-file').click()}>
                                <Upload size={16} /> Import Data
                            </button>
                            <input
                                id="import-file"
                                type="file"
                                accept=".json"
                                onChange={handleImport}
                                style={{ position: 'absolute', top: 0, left: 0, opacity: 0, width: '100%', height: '100%', cursor: 'pointer', display: 'none' }}
                            />
                        </div>

                        {/* Google Health connect/disconnect */}
                        <div style={{ width: '1px', background: 'var(--border-color)', margin: '0 10px' }}></div>

                        {gfitAuthLoading ? (
                            <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>Connecting…</span>
                        ) : !googleFitUser ? (
                            <button
                                onClick={initiateGoogleFitAuth}
                                style={{ background: '#4285F4', color: 'white', border: 'none', padding: '8px 16px', borderRadius: '4px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 600 }}
                            >
                                <Wifi size={16} /> Connect Google Health
                            </button>
                        ) : (
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
                                    <Wifi size={16} color="#4285F4" />
                                    <span>Google Health: <strong>{googleFitUser.email}</strong></span>
                                </div>
                                <button
                                    onClick={initiateGoogleFitAuth}
                                    title="Re-authorize Google Health"
                                    style={{ background: '#4285F4', color: 'white', border: 'none', padding: '4px 10px', borderRadius: '4px', cursor: 'pointer', fontSize: '0.8rem' }}
                                >
                                    Reconnect
                                </button>
                                <button
                                    onClick={async () => { await disconnectGoogleFit(user?.uid); setGoogleFitUser(null); }}
                                    style={{ background: 'transparent', color: 'var(--text-secondary)', border: '1px solid var(--border-color)', padding: '4px 10px', borderRadius: '4px', cursor: 'pointer', fontSize: '0.8rem' }}
                                >
                                    Disconnect
                                </button>
                            </div>
                        )}
                    </div>
                </div>

            </main >

            <footer style={{ marginTop: '4rem', textAlign: 'center', color: 'var(--text-secondary)', fontSize: '0.875rem' }}>
                <p>Data provided by Bureau of Meteorology (BOM), Open-Meteo API & OpenStreetMap. {user ? `Signed in as ${user.displayName}` : ''}</p>
            </footer>
        </div >
    );
};

export default Dashboard;
