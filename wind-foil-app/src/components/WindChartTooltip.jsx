import React, { useRef } from 'react';
import { ArrowUp, X } from 'lucide-react';

export function WindChartTooltip({ active, payload, unitLabel, onDismiss }) {
    const touchStartRef = useRef(null);

    if (!active || !payload || !payload.length) {
        return null;
    }

    const data = payload[0].payload;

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
                <span className="wind-chart-tooltip-time">
                    {data.displayDate} {data.label}
                </span>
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
                <div className="wind-chart-tooltip-row" style={{ color: 'var(--text-primary)' }}>
                    Speed: <strong>{data.chartSpeed}</strong> {unitLabel}
                </div>
                <div className="wind-chart-tooltip-row" style={{ color: '#fbbf24' }}>
                    Gusts: <strong>{data.chartGusts}</strong> {unitLabel}
                </div>
                {data.tide != null && (
                    <div className="wind-chart-tooltip-row" style={{ color: '#60a5fa' }}>
                        Tide: <strong>{data.tide.toFixed(2)} m</strong>
                    </div>
                )}
                {data.direction != null && (
                    <div className="wind-chart-tooltip-dir">
                        Dir: {data.direction}°
                        <ArrowUp size={13} style={{ transform: `rotate(${data.direction + 180}deg)` }} />
                    </div>
                )}
                {data.observedSpeed != null && (
                    <div className="wind-chart-tooltip-observed">
                        <div className="wind-chart-tooltip-row" style={{ color: 'var(--status-success)' }}>
                            BOM: <strong>{data.observedSpeed}</strong> {unitLabel}
                            {data.observedGusts != null && (
                                <> · G <strong>{data.observedGusts}</strong></>
                            )}
                        </div>
                        {(data.observedDirection != null || data.observedDirectionText) && (
                            <div className="wind-chart-tooltip-dir" style={{ color: 'var(--status-success)' }}>
                                BOM Dir: {data.observedDirection != null
                                    ? `${data.observedDirection}°${data.observedDirectionText ? ` (${data.observedDirectionText})` : ''}`
                                    : data.observedDirectionText}
                                {data.observedDirection != null && (
                                    <ArrowUp size={12} style={{ transform: `rotate(${data.observedDirection + 180}deg)` }} />
                                )}
                            </div>
                        )}
                    </div>
                )}
            </div>
        </div>
    );
}

export default WindChartTooltip;
