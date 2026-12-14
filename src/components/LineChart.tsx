import { useEffect, useRef, useState } from 'react';
import { niceTicks } from '../lib/stats';

export interface Pt { x: number; y: number }

/**
 * Single-series time chart: 2px line, 8px markers, recessive grid, one y-axis.
 * Touch or hover anywhere to get a crosshair and a value readout for the nearest session.
 */
export function LineChart({
  points, format, dateFmt, label, height = 180,
}: {
  points: Pt[];
  format: (v: number) => string;
  dateFmt: (t: number) => string;
  label: string;
  height?: number;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(340);
  const [hover, setHover] = useState<number | null>(null);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    setW(el.clientWidth);
    return () => ro.disconnect();
  }, []);

  if (!points.length) return <div className="chart-empty muted small">No data in this range.</div>;

  const padL = 44, padR = 12, padT = 12, padB = 26;
  const ys = points.map((p) => p.y);
  const ticks = niceTicks(Math.min(...ys), Math.max(...ys), 3);
  const y0 = ticks[0], y1 = ticks[ticks.length - 1];
  const xs = points.map((p) => p.x);
  let x0 = Math.min(...xs), x1 = Math.max(...xs);
  if (x1 === x0) { x0 -= 86_400_000 * 3; x1 += 86_400_000 * 3; }
  const sx = (x: number) => padL + ((x - x0) / (x1 - x0)) * (w - padL - padR);
  const sy = (y: number) => padT + (1 - (y - y0) / (y1 - y0 || 1)) * (height - padT - padB);
  const d = points.map((p, i) => `${i ? 'L' : 'M'}${sx(p.x).toFixed(1)},${sy(p.y).toFixed(1)}`).join('');
  const showDots = points.length <= 40;
  const last = points[points.length - 1];
  const hp = hover != null ? points[hover] : null;

  const pick = (clientX: number) => {
    const r = box.current!.getBoundingClientRect();
    const x = clientX - r.left;
    let best = 0, bd = Infinity;
    points.forEach((p, i) => { const dd = Math.abs(sx(p.x) - x); if (dd < bd) { bd = dd; best = i; } });
    setHover(best);
  };

  return (
    <figure className="chart" aria-label={label}>
      <div className="chart-readout">
        <span className="num chart-value">{format((hp ?? last).y)}</span>
        <span className="muted small">{hp ? dateFmt(hp.x) : `latest · ${dateFmt(last.x)}`}</span>
      </div>
      <div
        ref={box}
        className="chart-box"
        onPointerDown={(e) => pick(e.clientX)}
        onPointerMove={(e) => (e.pointerType === 'mouse' || e.buttons) && pick(e.clientX)}
        onPointerLeave={() => setHover(null)}
        onPointerUp={(e) => e.pointerType !== 'mouse' && setTimeout(() => setHover(null), 1500)}
        style={{ touchAction: 'pan-y' }}
      >
        <svg width={w} height={height} role="img" aria-label={`${label}: latest ${format(last.y)}`}>
          {ticks.map((t) => (
            <g key={t}>
              <line x1={padL} x2={w - padR} y1={sy(t)} y2={sy(t)} className="grid" />
              <text x={padL - 6} y={sy(t)} className="axis" textAnchor="end" dominantBaseline="middle">{format(t)}</text>
            </g>
          ))}
          <text x={padL} y={height - 6} className="axis">{dateFmt(points[0].x)}</text>
          {points.length > 1 && <text x={w - padR} y={height - 6} className="axis" textAnchor="end">{dateFmt(last.x)}</text>}
          <path d={d} className="line" />
          {showDots && points.map((p, i) => (
            <circle key={i} cx={sx(p.x)} cy={sy(p.y)} r={4} className="dot" />
          ))}
          {hp && (
            <g>
              <line x1={sx(hp.x)} x2={sx(hp.x)} y1={padT} y2={height - padB} className="crosshair" />
              <circle cx={sx(hp.x)} cy={sy(hp.y)} r={6} className="dot hot" />
            </g>
          )}
        </svg>
      </div>
    </figure>
  );
}
