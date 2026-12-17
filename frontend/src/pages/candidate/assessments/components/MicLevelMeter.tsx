import React, { useEffect, useRef } from 'react';

interface Props {
  /** Reads the current loudness, 0-1 (useMicrophone's getLevel). */
  getLevel: () => number;
  active: boolean;
  /** The small version for the exam's floating camera box. */
  compact?: boolean;
}

const REDRAW_MS = 60;

/**
 * A live microphone input meter. It redraws itself straight from the microphone through a CSS
 * variable rather than React state, so a moving bar costs no re-renders.
 */
const MicLevelMeter: React.FC<Props> = ({ getLevel, active, compact = false }) => {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.setProperty('--level', '0');
    if (!active) return;
    let shown = 0;
    const timer = setInterval(() => {
      const level = getLevel();
      // Rises at once and falls back gently, so short sounds stay visible for a moment.
      shown = level > shown ? level : shown * 0.8 + level * 0.2;
      el.style.setProperty('--level', shown.toFixed(3));
    }, REDRAW_MS);
    return () => clearInterval(timer);
  }, [active, getLevel]);

  return (
    <div ref={ref} className={`px-meter${compact ? ' compact' : ''}${active ? '' : ' off'}`} aria-hidden="true">
      <div className="px-meter-fill" />
    </div>
  );
};

export default MicLevelMeter;
