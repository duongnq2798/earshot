import {AbsoluteFill, OffthreadVideo, staticFile, useCurrentFrame, useVideoConfig, interpolate, spring} from 'remotion';
import {C, FONT} from './theme';
import {Captions, Cap} from './Captions';

export const LiveBadge = ({label}: {label: string}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const s = spring({frame: frame - 6, fps, config: {damping: 200}});
  const pulse = 0.55 + 0.45 * Math.abs(Math.sin(frame / 14));
  return (
    <div style={{position: 'absolute', top: 30, left: 34, display: 'flex', gap: 12, opacity: s, transform: `translateY(${(1 - s) * -16}px)`}}>
      <div style={{display: 'flex', alignItems: 'center', gap: 10, padding: '9px 18px', borderRadius: 999, background: 'rgba(11,18,32,0.88)', color: C.text, fontFamily: FONT, fontWeight: 700, fontSize: 24, letterSpacing: 1.5}}>
        <span style={{width: 13, height: 13, borderRadius: 99, background: C.red, opacity: pulse}} />
        LIVE IN JIRA
      </div>
      {label ? (
        <div style={{padding: '9px 18px', borderRadius: 999, background: 'rgba(11,18,32,0.72)', color: C.text, fontFamily: FONT, fontWeight: 600, fontSize: 24}}>{label}</div>
      ) : null}
    </div>
  );
};

export const Chip = ({children, style}: {children: React.ReactNode; style?: React.CSSProperties}) => (
  <div style={{padding: '10px 20px', borderRadius: 12, background: 'rgba(11,18,32,0.88)', color: C.text, fontFamily: FONT, fontWeight: 600, fontSize: 28, ...style}}>{children}</div>
);

// Counts real seconds from the note being saved to the warning in the panel; fast > 1 marks sped-up footage.
export const FastForward = ({from, to, realSeconds, fast = 1}: {from: number; to: number; realSeconds: number; fast?: number}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const t = frame / fps;
  if (t < from - 0.2 || t > to + 2.2) return null;
  const o = interpolate(t, [from - 0.2, from, to + 1.8, to + 2.2], [0, 1, 1, 0], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
  const real = Math.min(realSeconds, Math.max(0, ((t - from) / (to - from)) * realSeconds));
  const running = t >= from && t <= to;
  return (
    <div style={{position: 'absolute', top: 30, right: 34, opacity: o, display: 'flex', gap: 12}}>
      <Chip style={{fontVariantNumeric: 'tabular-nums', background: running && fast > 1 ? 'rgba(160,90,0,0.92)' : 'rgba(11,18,32,0.88)'}}>
        {running && fast > 1 ? `▶▶ ${fast}× ` : ''}Real time since the note was saved: {real.toFixed(1)} s
      </Chip>
    </div>
  );
};

export const LiveScene = ({id, label, caps, children}: {id: string; label: string; caps: Cap[]; children?: React.ReactNode}) => (
  <AbsoluteFill style={{background: C.ink}}>
    <OffthreadVideo src={staticFile(`clips/${id}.mp4`)} muted />
    <LiveBadge label={label} />
    {children}
    <Captions caps={caps} />
  </AbsoluteFill>
);
