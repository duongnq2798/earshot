import {useCurrentFrame, useVideoConfig, interpolate} from 'remotion';
import {C, FONT} from './theme';

export type Cap = {text: string; start: number; end: number};

export const Captions = ({caps, style}: {caps: Cap[]; style?: React.CSSProperties}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const t = frame / fps;
  const i = caps.findIndex((c, k) => t >= c.start - 0.05 && t < (caps[k + 1]?.start ?? c.end + 0.6));
  if (i < 0) return null;
  const c = caps[i];
  const o = interpolate(t, [c.start - 0.05, c.start + 0.1], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
  return (
    <div style={{position: 'absolute', left: 0, right: 0, bottom: 44, display: 'flex', justifyContent: 'center', ...style}}>
      <div
        style={{
          opacity: o,
          maxWidth: 1500,
          padding: '12px 28px',
          borderRadius: 14,
          background: 'rgba(11,18,32,0.82)',
          color: C.text,
          fontFamily: FONT,
          fontWeight: 600,
          fontSize: 40,
          lineHeight: 1.25,
          textAlign: 'center',
          boxShadow: '0 8px 30px rgba(0,0,0,0.25)',
        }}
      >
        {c.text}
      </div>
    </div>
  );
};
