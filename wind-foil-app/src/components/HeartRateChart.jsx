import React, { useMemo } from 'react';
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, ReferenceLine } from 'recharts';

const CustomHrTooltip = ({ active, payload }) => {
    if (active && payload && payload.length) {
        const data = payload[0].payload;
        const mins = Math.floor(data.timeSec / 60);
        const secs = Math.round(data.timeSec % 60);
        return (
            <div style={{
                backgroundColor: '#1e293b',
                padding: '8px 12px',
                border: '1px solid #334155',
                color: '#f8fafc',
                borderRadius: '6px',
                fontSize: '12px',
                boxShadow: '0 4px 12px rgba(0,0,0,0.4)',
            }}>
                <p style={{ margin: '0 0 4px 0', color: '#94a3b8' }}>⏱️ {mins}m {secs}s</p>
                <p style={{ margin: 0, fontWeight: 'bold', color: '#f87171', fontSize: '13px' }}>
                    ❤️ {data.bpm} <span style={{ fontSize: '11px', fontWeight: 'normal', color: '#cbd5e1' }}>bpm</span>
                </p>
            </div>
        );
    }
    return null;
};

const HeartRateChart = React.memo(({ streams, onHover }) => {
    const derived = useMemo(() => {
        if (!streams) return null;

        let timeArr = [];
        let hrArr = [];

        if (Array.isArray(streams)) {
            timeArr = streams.find(s => s.type === 'time')?.data || [];
            hrArr = streams.find(s => s.type === 'heartrate')?.data || [];
        } else {
            timeArr = streams.time?.data || [];
            hrArr = streams.heartrate?.data || [];
        }

        if (!hrArr || hrArr.length === 0) return null;

        const validPairs = [];
        let minBpm = Infinity;
        let maxBpm = -Infinity;
        let sumBpm = 0;

        for (let i = 0; i < hrArr.length; i++) {
            const raw = hrArr[i];
            if (raw && raw > 30 && raw < 250) {
                const bpm = Math.round(raw);
                if (bpm < minBpm) minBpm = bpm;
                if (bpm > maxBpm) maxBpm = bpm;
                sumBpm += bpm;
                validPairs.push({
                    origIdx: i,
                    timeSec: timeArr[i] || 0,
                    bpm,
                });
            }
        }

        if (validPairs.length < 2) return null;

        const avgBpm = Math.round(sumBpm / validPairs.length);

        // Peak-preserving downsampling to ~200 points for smooth, fast SVG rendering
        const targetPoints = 200;
        const step = Math.max(1, Math.ceil(validPairs.length / targetPoints));

        const chartData = [];
        for (let i = 0; i < validPairs.length; i += step) {
            let best = validPairs[i];
            if (step > 1) {
                const end = Math.min(validPairs.length, i + step);
                for (let j = i + 1; j < end; j++) {
                    if (validPairs[j].bpm > best.bpm) {
                        best = validPairs[j];
                    }
                }
            }
            chartData.push(best);
        }

        const yMin = Math.max(30, minBpm - 10);
        const yMax = Math.min(240, maxBpm + 10);

        return { chartData, minBpm, maxBpm, avgBpm, yMin, yMax };
    }, [streams]);

    if (!derived) return null;

    const { chartData, minBpm, maxBpm, avgBpm, yMin, yMax } = derived;

    return (
        <div style={{
            width: '100%',
            background: 'rgba(0,0,0,0.25)',
            borderRadius: '10px',
            border: '1px solid var(--border-color)',
            padding: '14px',
            marginTop: '16px',
        }}>
            <div style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: '12px',
                flexWrap: 'wrap',
                gap: '8px',
            }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <span style={{ fontSize: '1.1rem' }}>❤️</span>
                    <h4 style={{ margin: 0, color: 'var(--text-primary)', fontSize: '0.92rem', fontWeight: 600 }}>
                        Heart Rate Over Time
                    </h4>
                </div>

                <div style={{ display: 'flex', gap: '12px', fontSize: '0.78rem' }}>
                    <span style={{ color: 'var(--text-secondary)' }}>
                        Avg: <strong style={{ color: '#f87171' }}>{avgBpm} bpm</strong>
                    </span>
                    <span style={{ color: 'var(--text-secondary)' }}>
                        Max: <strong style={{ color: '#fb923c' }}>{maxBpm} bpm</strong>
                    </span>
                    <span style={{ color: 'var(--text-secondary)' }}>
                        Min: <strong style={{ color: '#38bdf8' }}>{minBpm} bpm</strong>
                    </span>
                </div>
            </div>

            <div style={{ width: '100%', height: 220 }}>
                <ResponsiveContainer width="100%" height="100%">
                    <AreaChart
                        data={chartData}
                        margin={{ top: 10, right: 10, left: -20, bottom: 0 }}
                        onMouseMove={(e) => {
                            if (e && e.activeTooltipIndex !== undefined && onHover) {
                                onHover(chartData[e.activeTooltipIndex]?.origIdx ?? null);
                            }
                        }}
                        onMouseLeave={() => {
                            if (onHover) onHover(null);
                        }}
                    >
                        <defs>
                            <linearGradient id="hrGradient" x1="0" y1="0" x2="0" y2="1">
                                <stop offset="5%" stopColor="#f87171" stopOpacity={0.4} />
                                <stop offset="95%" stopColor="#f87171" stopOpacity={0.0} />
                            </linearGradient>
                        </defs>

                        <CartesianGrid strokeDasharray="3 3" opacity={0.08} vertical={false} />

                        <XAxis
                            dataKey="timeSec"
                            tickFormatter={(sec) => `${Math.floor(sec / 60)}m`}
                            minTickGap={30}
                            stroke="var(--text-secondary)"
                            fontSize={11}
                        />

                        <YAxis
                            domain={[yMin, yMax]}
                            stroke="var(--text-secondary)"
                            fontSize={11}
                            tickFormatter={(val) => `${val}`}
                        />

                        <Tooltip content={<CustomHrTooltip />} />

                        <ReferenceLine
                            y={avgBpm}
                            stroke="#fb923c"
                            strokeDasharray="4 4"
                            strokeWidth={1}
                            label={{
                                value: `Avg ${avgBpm}`,
                                fill: '#fb923c',
                                fontSize: 10,
                                position: 'insideTopRight',
                            }}
                        />

                        <Area
                            type="monotone"
                            dataKey="bpm"
                            stroke="#f87171"
                            strokeWidth={2}
                            fillOpacity={1}
                            fill="url(#hrGradient)"
                            dot={false}
                            activeDot={{ r: 5, fill: '#ef4444', stroke: '#ffffff', strokeWidth: 2 }}
                            name="Heart Rate"
                            isAnimationActive={false}
                        />
                    </AreaChart>
                </ResponsiveContainer>
            </div>
        </div>
    );
});

export default HeartRateChart;
