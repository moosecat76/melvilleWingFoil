import { useState, useRef, useEffect, useCallback } from 'react';

const SUPPRESS_AFTER_DISMISS_MS = 450;

export function useDismissibleTooltip(resetKey) {
    const [tooltipHidden, setTooltipHidden] = useState(false);
    const [prevResetKey, setPrevResetKey] = useState(resetKey);
    if (prevResetKey !== resetKey) {
        setPrevResetKey(resetKey);
        setTooltipHidden(true);
    }

    const tooltipHiddenRef = useRef(false);
    const chartContainerRef = useRef(null);
    const activeIndexRef = useRef(null);
    const wasOpenAtIndexRef = useRef(null);
    const touchStartPosRef = useRef(null);
    const touchDraggedRef = useRef(false);
    const suppressUntilRef = useRef(0);
    const lastScrollYRef = useRef(typeof window !== 'undefined' ? window.scrollY : 0);

    useEffect(() => {
        tooltipHiddenRef.current = tooltipHidden;
        if (tooltipHidden) {
            activeIndexRef.current = null;
            wasOpenAtIndexRef.current = null;
        }
    }, [tooltipHidden]);

    const setHidden = useCallback((val) => {
        tooltipHiddenRef.current = val;
        setTooltipHidden(val);
    }, []);

    const dismissTooltip = useCallback((suppressMouse = true) => {
        setHidden(true);
        activeIndexRef.current = null;
        wasOpenAtIndexRef.current = null;
        if (suppressMouse) {
            suppressUntilRef.current = Date.now() + SUPPRESS_AFTER_DISMISS_MS;
        }
    }, [setHidden]);

    const dismissFromInside = useCallback(() => dismissTooltip(true), [dismissTooltip]);

    useEffect(() => {
        const handleOutside = (e) => {
            if (
                chartContainerRef.current &&
                !chartContainerRef.current.contains(e.target) &&
                !tooltipHiddenRef.current
            ) {
                dismissTooltip(false);
            }
        };

        const handleScroll = () => {
            const currentY = window.scrollY;
            if (Math.abs(currentY - lastScrollYRef.current) > 12) {
                lastScrollYRef.current = currentY;
                if (!tooltipHiddenRef.current && activeIndexRef.current != null) {
                    dismissTooltip(false);
                }
            }
        };

        const handleKeyDown = (e) => {
            if (e.key === 'Escape' && !tooltipHiddenRef.current) {
                dismissTooltip(false);
            }
        };

        document.addEventListener('touchstart', handleOutside, { passive: true });
        document.addEventListener('mousedown', handleOutside);
        window.addEventListener('scroll', handleScroll, { passive: true });
        document.addEventListener('keydown', handleKeyDown);

        return () => {
            document.removeEventListener('touchstart', handleOutside);
            document.removeEventListener('mousedown', handleOutside);
            window.removeEventListener('scroll', handleScroll);
            document.removeEventListener('keydown', handleKeyDown);
        };
    }, [dismissTooltip]);

    const containerProps = {
        onTouchStart: useCallback((e) => {
            suppressUntilRef.current = 0;
            wasOpenAtIndexRef.current = !tooltipHiddenRef.current ? activeIndexRef.current : null;
            touchDraggedRef.current = false;
            const t = e.touches && e.touches[0];
            touchStartPosRef.current = t ? { x: t.clientX, y: t.clientY } : null;
        }, []),
        onTouchMove: useCallback((e) => {
            const start = touchStartPosRef.current;
            const t = e.touches && e.touches[0];
            if (!start || !t) return;

            const dx = Math.abs(t.clientX - start.x);
            const dy = Math.abs(t.clientY - start.y);

            if (dx > 8 || dy > 8) {
                touchDraggedRef.current = true;
            }

            if (dy > 10 && dy > dx * 1.2) {
                dismissTooltip(true);
            } else if (dx > 6 && dx >= dy) {
                if (tooltipHiddenRef.current) {
                    setHidden(false);
                }
            }
        }, [dismissTooltip, setHidden]),
        onTouchCancel: useCallback(() => {
            dismissTooltip(true);
        }, [dismissTooltip]),
    };

    const handleMouseEnterOrMove = useCallback((state) => {
        if (Date.now() < suppressUntilRef.current) return;
        if (state && state.activeTooltipIndex != null) {
            activeIndexRef.current = state.activeTooltipIndex;
            if (tooltipHiddenRef.current) {
                setHidden(false);
            }
        }
    }, [setHidden]);

    const chartHandlers = {
        onMouseEnter: handleMouseEnterOrMove,
        onMouseMove: handleMouseEnterOrMove,
        onTouchMove: useCallback((state) => {
            if (Date.now() < suppressUntilRef.current) return;
            if (state && state.activeTooltipIndex != null) {
                activeIndexRef.current = state.activeTooltipIndex;
            }
        }, []),
        onMouseLeave: useCallback(() => {
            activeIndexRef.current = null;
            wasOpenAtIndexRef.current = null;
            if (tooltipHiddenRef.current) {
                setHidden(false);
            }
        }, [setHidden]),
        onClick: useCallback((state) => {
            if (Date.now() < suppressUntilRef.current) return;
            if (
                !touchDraggedRef.current &&
                wasOpenAtIndexRef.current != null &&
                state &&
                state.activeTooltipIndex != null &&
                String(state.activeTooltipIndex) === String(wasOpenAtIndexRef.current)
            ) {
                wasOpenAtIndexRef.current = null;
                dismissTooltip(true);
                return;
            }
            wasOpenAtIndexRef.current = null;
            if (state && state.activeTooltipIndex != null) {
                activeIndexRef.current = state.activeTooltipIndex;
                if (tooltipHiddenRef.current) {
                    setHidden(false);
                }
            }
        }, [dismissTooltip, setHidden]),
    };

    return {
        chartContainerRef,
        containerProps,
        chartHandlers,
        tooltipActive: tooltipHidden ? false : undefined,
        dismissTooltip,
        dismissFromInside,
    };
}

export default useDismissibleTooltip;
