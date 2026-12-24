import React, { useRef } from 'react';
import { format } from 'date-fns';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Area, ComposedChart, ReferenceLine, Label } from 'recharts';
import { ArrowUp, X } from 'lucide-react';
import { useDismissibleTooltip } from '../hooks/useDismissibleTooltip';

const CustomArrowDot = (props) => {
    const { cx, cy, payload, index, dataKey, color } = props;
    if (index % 2 !== 0) return null; // Show every 2nd dot to avoid clutter

    const direction = dataKey === 'actualSpeed' ? payload.actualDirection : payload.direction;
    if (direction == null) return null;

    return (
        <svg x={cx - 8} y={cy - 8} width={16} height={16} style={{ overflow: 'visible' }}>
            <line
                x1="8" y1="8" x2="8" y2="-2"
                stroke={color || "var(--accent-primary)"}
                strokeWidth="2"
                transform={`rotate(${direction + 180} 8 8)`}
            />
            <polygon
                points="8,-5 5,0 11,0"
                fill={color || "var(--accent-primary)"}
                transform={`rotate(${direction + 180} 8 8)`}
            />
        </svg>
    );
};

const TodayTooltipContent = ({ active, payload, unitLabel, onDismiss }) => {
    const touchStartRef = useRef(null);

    if (!active || !payload || !payload.length) return null;

    const d = payload[0].payload;

    const handleTouchStart = (e) => {
        e.stopPropagation();
        const t = e.touches && e.touches[0];
        touchStartRef.current = t ? { x: t.clientX, y: t.clientY } : null;
    };

    const handleTouchEnd = (e) => {
        const start = touchStartRef.current;
        touchStartRef.current = null;
        const t = e.changedTouches && e.changedTouches[0];
        if (start && t) {
            const dist = Math.hypot(t.clientX - start.x, t.clientY - start.y);
            if (dist <= 10) {
                e.preventDefault();
                e.stopPropagation();
                if (onDismiss) onDismiss();
            }
        }
    };

    const handleClick = (e) => {
        e.stopPropagation();
        if (onDismiss) onDismiss();
    };

    return (
        <div
            className="wind-chart-tooltip"
            role="status"
            onTouchStart={handleTouchStart}
            onTouchEnd={handleTouchEnd}
            onClick={handleClick}
        >
            <div className="wind-chart-tooltip-header">
                <span className="wind-chart-tooltip-time">{format(new Date(d.time), 'HH:mm')}</span>
                {onDismiss && (
                    <button
                        type="button"
                        className="wind-chart-tooltip-close"
                        aria-label="Dismiss forecast tooltip"
                        title="Dismiss"
                        onTouchStart={(e) => e.stopPropagation()}
                        onTouchEnd={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            onDismiss();
                        }}
                        onClick={(e) => {
                            e.stopPropagation();
                            onDismiss();
                        }}
                    >
                        <X size={13} strokeWidth={2.5} />
                    </button>
                )}
            </div>
            <div className="wind-chart-tooltip-body">
                <div className="wind-chart-tooltip-row" style={{ color: 'var(--accent-primary)' }}>
                    Forecast: <strong>{d.chartSpeed}</strong> {unitLabel}
                </div>
                {d.actualSpeed != null && (
                    <div className="wind-chart-tooltip-row" style={{ color: 'var(--status-success)' }}>
                        Actual: <strong>{d.actualSpeed}</strong> {unitLabel}
                    </div>
                )}
                {d.direction != null && (
                    <div className="wind-chart-tooltip-dir">
                        Dir: {d.direction}°
                        <ArrowUp size={12} style={{ transform: `rotate(${d.direction + 180}deg)` }} />
                    </div>
                )}
            </div>
        </div>
    );
};

const TodayForecastChart = ({ data, unitLabel }) => {
    const {
        chartContainerRef,
        containerProps,
        chartHandlers,
        tooltipActive,
        dismissFromInside,
    } = useDismissibleTooltip();

    if (!data || data.length === 0) return null;

    // Unit conversion helpers (duplicated for simplicity, or we could pass already converted data)
    // Actually, in ForecastPage, the data is mapped before passing.
    // So we assume the data passed here already has chartSpeed, chartGusts, actualSpeed, etc.

    return (
        <div className="glass-panel wind-chart-panel" style={{ marginBottom: '2rem' }}>
            <h3 className="card-title">Today's Comparison (Forecast vs Actual)</h3>
            <div ref={chartContainerRef} className="wind-chart-plot-area" {...containerProps}>
                <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart data={data} margin={{ top: 10, right: 10, left: 0, bottom: 0 }} {...chartHandlers}>
                    <defs>
                        <linearGradient id="colorForecast" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="var(--accent-primary)" stopOpacity={0.2} />
                            <stop offset="95%" stopColor="var(--accent-primary)" stopOpacity={0} />
                        </linearGradient>
                        <linearGradient id="colorActual" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="var(--status-success)" stopOpacity={0.3} />
                            <stop offset="95%" stopColor="var(--status-success)" stopOpacity={0} />
                        </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.1} vertical={false} />

                    <XAxis
                        dataKey="time"
                        stroke="var(--text-secondary)"
                        fontSize={12}
                        tickMargin={10}
                        tickFormatter={(val) => format(new Date(val), 'HH:mm')}
                    />

                    <YAxis
                        stroke="var(--text-secondary)"
                        fontSize={12}
                        domain={[0, 'auto']}
                        allowDecimals={false}
                        label={{
                            value: `Speed (${unitLabel})`,
                            angle: -90,
                            position: 'insideLeft',
                            style: { textAnchor: 'middle', fill: 'var(--text-secondary)' }
                        }}
                    />

                    <Tooltip
                        active={tooltipActive}
                        wrapperStyle={{ zIndex: 20, outline: 'none' }}
                        content={<TodayTooltipContent unitLabel={unitLabel} onDismiss={dismissFromInside} />}
                    />

                    {/* NOW Indicator */}
                    {(() => {
                        const now = new Date();
                        const closest = data.reduce((prev, curr) =>
                            Math.abs(curr.time - now.getTime()) < Math.abs(prev.time - now.getTime()) ? curr : prev
                            , data[0]);

                        return closest ? (
                            <ReferenceLine x={closest.time} stroke="#ff4757" strokeDasharray="5 5" strokeWidth={2} isFront>
                                <Label value="NOW" position="insideTop" offset={25} fill="#ff4757" fontSize={12} fontWeight="bold" />
                            </ReferenceLine>
                        ) : null;
                    })()}

                    {/* Forecast Area */}
                    <Area
                        type="monotone"
                        dataKey="chartSpeed"
                        name="Forecast"
                        stroke="var(--accent-primary)"
                        fillOpacity={1}
                        fill="url(#colorForecast)"
                        strokeWidth={2}
                        dot={<CustomArrowDot color="var(--accent-primary)" />}
                    />

                    {/* Actual Line */}
                    <Line
                        type="monotone"
                        dataKey="actualSpeed"
                        name="Actual"
                        stroke="var(--status-success)"
                        strokeWidth={3}
                        dot={<CustomArrowDot color="var(--status-success)" />}
                        connectNulls
                    />
                    </ComposedChart>
                </ResponsiveContainer>
            </div>
        </div>
    );
};

export default TodayForecastChart;
