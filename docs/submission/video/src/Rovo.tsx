import {AbsoluteFill, OffthreadVideo, staticFile, useCurrentFrame, useVideoConfig, spring, interpolate} from 'remotion';
import {C, FONT} from './theme';
import {Captions, Cap} from './Captions';
import {LiveBadge} from './Live';

const Appear = ({at, children, style}: {at: number; children: React.ReactNode; style?: React.CSSProperties}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const s = spring({frame: frame - at * fps, fps, config: {damping: 200}});
  return <div style={{opacity: s, transform: `translateY(${(1 - s) * 24}px)`, ...style}}>{children}</div>;
};

const Bubble = ({text}: {text: string}) => (
  <div style={{alignSelf: 'flex-start', padding: '20px 28px', borderRadius: 22, background: C.text, color: C.ink, fontFamily: FONT, fontWeight: 600, fontSize: 40, lineHeight: 1.25, maxWidth: 1000}}>{text}</div>
);

const Tool = ({text}: {text: string}) => (
  <div style={{display: 'flex', alignItems: 'center', gap: 12, color: C.sub, fontFamily: FONT, fontSize: 30}}>
    <span style={{width: 26, height: 26, borderRadius: 99, background: C.green, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', color: C.ink, fontSize: 18, fontWeight: 800}}>✓</span>
    Tool call: <span style={{color: C.text, fontWeight: 600}}>{text}</span>
  </div>
);

export const RovoScene = ({caps}: {caps: Cap[]}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const zoom = interpolate(frame, [0, 34 * fps], [1, 1.015]);
  return (
    <AbsoluteFill style={{background: `radial-gradient(1200px 800px at 20% 30%, ${C.ink2}, ${C.ink})`}}>
      <div style={{position: 'absolute', left: 120, top: 150, width: 1020, display: 'flex', flexDirection: 'column', gap: 26}}>
        <Appear at={0.3}>
          <div style={{color: C.amber, fontFamily: FONT, fontWeight: 700, fontSize: 30, letterSpacing: 3}}>ROVO AGENT · EARSHOT</div>
        </Appear>
        <Appear at={4.8}><Bubble text="What has Kestrel Logistics been told this week?" /></Appear>
        <Appear at={7.5}><Tool text="What was the customer told" /></Appear>
        <Appear at={11.2}>
          <div style={{color: C.sub, fontFamily: FONT, fontSize: 32, lineHeight: 1.35}}>Public replies by request key, each with a quote.</div>
        </Appear>
        <Appear at={17.6}><Bubble text="Which replies did customers never see in FERN2?" /></Appear>
        <Appear at={19.5}><Tool text="List unseen replies" /></Appear>
        <Appear at={22.8}>
          <div style={{color: C.sub, fontFamily: FONT, fontSize: 32, lineHeight: 1.35}}>Six internal notes, each with why it reads like a reply, including the two posted earlier in this video.</div>
        </Appear>
      </div>
      <div style={{position: 'absolute', right: 120, top: 34, width: 546, height: 1012, overflow: 'hidden', borderRadius: 18, boxShadow: '0 30px 80px rgba(0,0,0,0.5)', transform: `scale(${zoom})`, background: 'white'}}>
        <OffthreadVideo src={staticFile('clips/s07-rovo.mp4')} muted style={{width: 552, height: 1036, marginTop: -10}} />
      </div>
      <div style={{position: 'absolute', left: 120, bottom: 150}}>
        <div style={{color: C.sub, fontFamily: FONT, fontSize: 24}}>Footage sped up 2–5× while the agent works.</div>
      </div>
      <LiveBadge label="" />
      <Captions caps={caps} style={{left: 60, right: 760, bottom: 40}} />
    </AbsoluteFill>
  );
};
