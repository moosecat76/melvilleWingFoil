import React from 'react';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import WindChartTooltip from '../WindChartTooltip';
import { useDismissibleTooltip } from '../../hooks/useDismissibleTooltip';

const samplePayload = [
    {
        payload: {
            displayDate: 'Dec 24',
            label: '15:00',
            chartSpeed: 14.5,
            chartGusts: 19.2,
            tide: 0.75,
            direction: 225,
            observedSpeed: 13.8,
            observedGusts: 18.0,
            observedDirection: 220,
            observedDirectionText: 'SW',
        },
    },
];

function HookHarness({ resetKey = '3-melville' }) {
    const {
        chartContainerRef,
        containerProps,
        chartHandlers,
        tooltipActive,
        dismissFromInside,
    } = useDismissibleTooltip(resetKey);

    return (
        <div>
            <div data-testid="outside">Outside Header</div>
            <div
                data-testid="plot-area"
                ref={chartContainerRef}
                {...containerProps}
            >
                <div data-testid="active-state">
                    {tooltipActive === undefined ? 'undefined' : String(tooltipActive)}
                </div>
                <button
                    type="button"
                    data-testid="mouse-enter-0"
                    onClick={() => chartHandlers.onMouseEnter({ activeTooltipIndex: 0 })}
                >
                    enter 0
                </button>
                <button
                    type="button"
                    data-testid="mouse-move-1"
                    onClick={() => chartHandlers.onMouseMove({ activeTooltipIndex: 1 })}
                >
                    move 1
                </button>
                <button
                    type="button"
                    data-testid="mouse-leave"
                    onClick={() => chartHandlers.onMouseLeave()}
                >
                    leave
                </button>
                <button
                    type="button"
                    data-testid="chart-click-0"
                    onClick={() => chartHandlers.onClick({ activeTooltipIndex: 0 })}
                >
                    click 0
                </button>
                <button
                    type="button"
                    data-testid="chart-click-2"
                    onClick={() => chartHandlers.onClick({ activeTooltipIndex: 2 })}
                >
                    click 2
                </button>
                <button
                    type="button"
                    data-testid="dismiss-inside"
                    onClick={dismissFromInside}
                >
                    dismiss
                </button>
            </div>
        </div>
    );
}

describe('WindChartTooltip', () => {
    it('returns null when inactive or payload is empty', () => {
        const { container, rerender } = render(
            <WindChartTooltip active={false} payload={samplePayload} unitLabel="kts" />
        );
        expect(container.firstChild).toBeNull();

        rerender(<WindChartTooltip active={true} payload={[]} unitLabel="kts" />);
        expect(container.firstChild).toBeNull();
    });

    it('renders forecast, tide, direction, BOM observed data, and close button', () => {
        const onDismiss = vi.fn();
        render(
            <WindChartTooltip
                active={true}
                payload={samplePayload}
                unitLabel="kts"
                onDismiss={onDismiss}
            />
        );

        const tooltip = screen.getByRole('status');
        expect(tooltip.classList.contains('wind-chart-tooltip')).toBe(true);
        expect(screen.getByText('Dec 24 15:00')).toBeInTheDocument();
        expect(screen.getByText('14.5')).toBeInTheDocument();
        expect(screen.getByText('19.2')).toBeInTheDocument();
        expect(screen.getByText('0.75 m')).toBeInTheDocument();
        expect(screen.getByText(/Dir: 225°/)).toBeInTheDocument();
        expect(screen.getByText('13.8')).toBeInTheDocument();
        expect(screen.getByText('18')).toBeInTheDocument();
        expect(screen.getByText(/BOM Dir: 220° \(SW\)/)).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Dismiss forecast tooltip' })).toBeInTheDocument();
    });

    it('calls onDismiss and stops propagation when clicking the close button', () => {
        const onDismiss = vi.fn();
        const parentClick = vi.fn();
        render(
            <div onClick={parentClick}>
                <WindChartTooltip
                    active={true}
                    payload={samplePayload}
                    unitLabel="kts"
                    onDismiss={onDismiss}
                />
            </div>
        );

        fireEvent.click(screen.getByRole('button', { name: 'Dismiss forecast tooltip' }));
        expect(onDismiss).toHaveBeenCalledTimes(1);
        expect(parentClick).not.toHaveBeenCalled();
    });

    it('calls onDismiss on touch tap but not on touch drag > 10px', () => {
        const onDismiss = vi.fn();
        render(
            <WindChartTooltip
                active={true}
                payload={samplePayload}
                unitLabel="kts"
                onDismiss={onDismiss}
            />
        );

        const tooltip = screen.getByRole('status');

        // Tap (movement <= 10px)
        fireEvent.touchStart(tooltip, { touches: [{ clientX: 50, clientY: 50 }] });
        fireEvent.touchEnd(tooltip, { changedTouches: [{ clientX: 54, clientY: 53 }] });
        expect(onDismiss).toHaveBeenCalledTimes(1);

        // Drag (movement > 10px)
        fireEvent.touchStart(tooltip, { touches: [{ clientX: 50, clientY: 50 }] });
        fireEvent.touchEnd(tooltip, { changedTouches: [{ clientX: 70, clientY: 50 }] });
        expect(onDismiss).toHaveBeenCalledTimes(1);
    });
});

describe('useDismissibleTooltip', () => {
    beforeEach(() => {
        vi.useFakeTimers();
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('starts with tooltipActive undefined even on initial mount with resetKey', () => {
        render(<HookHarness resetKey="3-melville" />);
        expect(screen.getByTestId('active-state').textContent).toBe('undefined');
    });

    it('dismisses inside and suppresses synthetic mousemove during suppression window', () => {
        render(<HookHarness />);

        fireEvent.click(screen.getByTestId('mouse-enter-0'));
        expect(screen.getByTestId('active-state').textContent).toBe('undefined');

        fireEvent.click(screen.getByTestId('dismiss-inside'));
        expect(screen.getByTestId('active-state').textContent).toBe('false');

        // Immediate synthetic mousemove is suppressed
        fireEvent.click(screen.getByTestId('mouse-move-1'));
        expect(screen.getByTestId('active-state').textContent).toBe('false');

        // After suppression expires, mousemove reveals tooltip again
        act(() => {
            vi.advanceTimersByTime(500);
        });
        fireEvent.click(screen.getByTestId('mouse-move-1'));
        expect(screen.getByTestId('active-state').textContent).toBe('undefined');
    });

    it('dismisses when clicking or touching outside chartContainerRef', () => {
        render(<HookHarness />);

        fireEvent.mouseDown(screen.getByTestId('outside'));
        expect(screen.getByTestId('active-state').textContent).toBe('false');

        // Re-open via mouseMove
        fireEvent.click(screen.getByTestId('mouse-move-1'));
        expect(screen.getByTestId('active-state').textContent).toBe('undefined');

        fireEvent.touchStart(screen.getByTestId('outside'));
        expect(screen.getByTestId('active-state').textContent).toBe('false');
    });

    it('dismisses on vertical touch drag and reveals on horizontal scrub', () => {
        render(<HookHarness />);
        const plot = screen.getByTestId('plot-area');

        // Vertical drag dismisses
        fireEvent.touchStart(plot, { touches: [{ clientX: 100, clientY: 100 }] });
        fireEvent.touchMove(plot, { touches: [{ clientX: 102, clientY: 125 }] });
        expect(screen.getByTestId('active-state').textContent).toBe('false');

        // Horizontal scrub on a fresh touch reveals
        fireEvent.touchStart(plot, { touches: [{ clientX: 100, clientY: 100 }] });
        fireEvent.touchMove(plot, { touches: [{ clientX: 120, clientY: 102 }] });
        expect(screen.getByTestId('active-state').textContent).toBe('undefined');
    });

    it('toggles closed when tapping the same active point, stays open on different point', () => {
        render(<HookHarness />);
        const plot = screen.getByTestId('plot-area');

        // Tooltip is open at index 0
        fireEvent.click(screen.getByTestId('mouse-enter-0'));
        expect(screen.getByTestId('active-state').textContent).toBe('undefined');

        // Tap different point (index 2) keeps it open
        fireEvent.touchStart(plot, { touches: [{ clientX: 100, clientY: 100 }] });
        fireEvent.click(screen.getByTestId('chart-click-2'));
        expect(screen.getByTestId('active-state').textContent).toBe('undefined');

        // Set active back to index 0, then tap index 0 again -> dismisses
        fireEvent.click(screen.getByTestId('mouse-enter-0'));
        fireEvent.touchStart(plot, { touches: [{ clientX: 100, clientY: 100 }] });
        fireEvent.click(screen.getByTestId('chart-click-0'));
        expect(screen.getByTestId('active-state').textContent).toBe('false');
    });

    it('resets tooltipActive to undefined on mouseLeave', () => {
        render(<HookHarness />);

        fireEvent.click(screen.getByTestId('dismiss-inside'));
        expect(screen.getByTestId('active-state').textContent).toBe('false');

        fireEvent.click(screen.getByTestId('mouse-leave'));
        expect(screen.getByTestId('active-state').textContent).toBe('undefined');
    });

    it('dismisses an open tooltip when resetKey changes', () => {
        const { rerender } = render(<HookHarness resetKey="3-melville" />);
        fireEvent.click(screen.getByTestId('mouse-enter-0'));
        expect(screen.getByTestId('active-state').textContent).toBe('undefined');

        rerender(<HookHarness resetKey="7-melville" />);
        expect(screen.getByTestId('active-state').textContent).toBe('false');
    });
});
