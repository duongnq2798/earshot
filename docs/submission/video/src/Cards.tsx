import {AbsoluteFill, useCurrentFrame, useVideoConfig, spring, interpolate} from 'remotion';
import {C, FONT} from './theme';
import {Captions, Cap} from './Captions';

const BG = ({children}: {children: React.ReactNode}) => {
  const frame = useCurrentFrame();
  const drift = interpolate(frame, [0, 900], [0, 60]);
  return (
    <AbsoluteFill style={{background: `radial-gradient(1400px 900px at ${30 + drift / 10}% ${35}%, ${C.ink2}, ${C.ink})`, fontFamily: FONT, color: C.text}}>
      {children}
    </AbsoluteFill>
  );
};

const Up = ({at, children, style}: {at: number; children: React.ReactNode; style?: React.CSSProperties}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const s = spring({frame: frame - at * fps, fps, config: {damping: 200}});
  return <div style={{opacity: s, transform: `translateY(${(1 - s) * 30}px)`, ...style}}>{children}</div>;
};

export const EarMark = ({size = 150}: {size?: number}) => {
  const frame = useCurrentFrame();
  const w = (k: number) => 0.35 + 0.65 * Math.max(0, Math.sin(frame / 12 - k * 0.9));
  return (
    <svg width={size * 1.5} height={size} viewBox="0 0 150 100">
      <path d="M38 78 C26 74 22 62 26 52 C29 44 22 40 22 30 C22 14 36 4 52 4 C70 4 82 17 82 34 C82 47 74 52 68 58 C63 63 64 72 56 78 C51 82 44 81 38 78 Z" fill="none" stroke={C.text} strokeWidth="7" strokeLinejoin="round" />
      <path d="M44 30 C44 22 50 18 56 18 C63 18 68 23 68 31 C68 38 60 40 58 47" fill="none" stroke={C.text} strokeWidth="6" strokeLinecap="round" />
      {[0, 1, 2].map((k) => (
        <path key={k} d={`M${98 + k * 16} ${30 - k * 8} Q${110 + k * 18} 50 ${98 + k * 16} ${70 + k * 8}`} fill="none" stroke={C.amber} strokeWidth="6" strokeLinecap="round" opacity={w(k)} />
      ))}
    </svg>
  );
};

export const TitleCard = ({caps}: {caps: Cap[]}) => (
  <BG>
    <AbsoluteFill style={{alignItems: 'center', justifyContent: 'center', gap: 28}}>
      <Up at={0.2}><div style={{color: C.amber, fontWeight: 700, fontSize: 30, letterSpacing: 4}}>A FORGE APP FOR JIRA SERVICE MANAGEMENT</div></Up>
      <Up at={0.5} style={{display: 'flex', alignItems: 'center', gap: 34}}>
        <EarMark size={150} />
        <div style={{fontSize: 170, fontWeight: 700, letterSpacing: -3}}>Earshot</div>
      </Up>
      <Up at={1.2}><div style={{fontSize: 52, color: C.sub, textAlign: 'center', maxWidth: 1400}}>What the customer actually saw and was told.</div></Up>
      <Up at={9.5}><div style={{marginTop: 30, fontSize: 34, color: C.text, padding: '14px 30px', border: `2px solid ${C.amber}`, borderRadius: 999}}>Everything after the next card is the app running live in Jira.</div></Up>
    </AbsoluteFill>
    <Captions caps={caps} />
  </BG>
);

const Lock = () => (
  <svg width="30" height="30" viewBox="0 0 24 24"><rect x="5" y="10" width="14" height="10" rx="2" fill="#7A5B00" /><path d="M8 10 V7 a4 4 0 0 1 8 0 V10" fill="none" stroke="#7A5B00" strokeWidth="2.2" /></svg>
);

const Typed = ({text, at, cps = 28}: {text: string; at: number; cps?: number}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const n = Math.max(0, Math.floor((frame / fps - at) * cps));
  return <span>{text.slice(0, n)}<span style={{opacity: n < text.length && n > 0 ? 1 : 0}}>|</span></span>;
};

const at = (caps: Cap[], word: string, fallback: number) => caps.find((c) => c.text.includes(word))?.start ?? fallback;

export const WhyCard = ({caps}: {caps: Cap[]}) => {
  const tNote = at(caps, 'Hi Dana', 2);
  const tNever = at(caps, 'never sees', 9);
  const tWeek = at(caps, 'a week later', 12);
  const t2025 = at(caps, '2025', 17);
  const tVotes = at(caps, 'most voted', 22);
  return (
    <BG>
      <div style={{position: 'absolute', left: 140, top: 110, color: C.amber, fontWeight: 700, fontSize: 30, letterSpacing: 4}}>THE PROBLEM</div>
      <Up at={tNote - 0.6} style={{position: 'absolute', left: 140, top: 180, width: 980}}>
        <div style={{background: '#FFF7D6', borderRadius: 20, padding: '30px 36px', color: '#172B4D', boxShadow: '0 24px 60px rgba(0,0,0,0.35)'}}>
          <div style={{display: 'flex', alignItems: 'center', gap: 12, fontSize: 28, fontWeight: 700, color: '#7A5B00'}}><Lock /> Internal note · agent</div>
          <div style={{marginTop: 18, fontSize: 44, lineHeight: 1.3, minHeight: 116}}><Typed text="Hi Dana, the export is fixed. Please try again." at={tNote} /></div>
        </div>
      </Up>
      <Up at={tNever} style={{position: 'absolute', left: 1180, top: 230, width: 620}}>
        <div style={{fontSize: 62, fontWeight: 700, lineHeight: 1.1}}>Dana never sees it.</div>
      </Up>
      <Up at={tWeek} style={{position: 'absolute', left: 1180, top: 340, width: 620}}>
        <div style={{fontSize: 38, color: C.sub, lineHeight: 1.3}}>A week later, Dana writes:<br /><span style={{color: C.text, fontStyle: 'italic'}}>“I never heard back.”</span></div>
      </Up>
      <div style={{position: 'absolute', left: 140, right: 140, top: 560, display: 'flex', gap: 40}}>
        <Up at={t2025} style={{flex: 1}}>
          <div style={{borderTop: `4px solid ${C.amber}`, paddingTop: 22}}>
            <div style={{fontSize: 74, fontWeight: 700}}>2025</div>
            <div style={{fontSize: 36, color: C.sub, lineHeight: 1.3}}>The default comment on transition screens became an internal note.</div>
          </div>
        </Up>
        <Up at={tVotes} style={{flex: 1}}>
          <div style={{borderTop: `4px solid ${C.blue}`, paddingTop: 22}}>
            <div style={{fontSize: 74, fontWeight: 700}}>Most voted</div>
            <div style={{fontSize: 36, color: C.sub, lineHeight: 1.3}}>The most voted open requests for the product are about what the customer can see.</div>
          </div>
        </Up>
      </div>
      <Captions caps={caps} />
    </BG>
  );
};

const Stat = ({big, small, color, t}: {big: string; small: string; color: string; t: number}) => (
  <Up at={t} style={{flex: 1}}>
    <div style={{borderTop: `4px solid ${color}`, paddingTop: 22}}>
      <div style={{fontSize: 110, fontWeight: 700, lineHeight: 1}}>{big}</div>
      <div style={{marginTop: 14, fontSize: 34, color: C.sub, lineHeight: 1.3}}>{small}</div>
    </div>
  </Up>
);

export const CloseCard = ({caps}: {caps: Cap[]}) => {
  const tA = at(caps, 'ninety-five', 2);
  const tB = at(caps, 'false alarms', 4);
  const tC = at(caps, 'sixty', 8);
  const tEnd = at(caps, 'Earshot.', 14);
  return (
    <BG>
      <div style={{position: 'absolute', left: 140, top: 110, color: C.amber, fontWeight: 700, fontSize: 30, letterSpacing: 4}}>MEASURED, NOT CLAIMED</div>
      <div style={{position: 'absolute', left: 140, right: 140, top: 190, display: 'flex', gap: 50}}>
        <Stat t={tA} big="95%" color={C.green} small="of notes found by the rules, on a second set of 40 notes" />
        <Stat t={tB} big="0" color={C.blue} small="false alarms on that set" />
        <Stat t={tC} big="60%" color={C.amber} small="found by the rules alone on the locked blind set, written without seeing the rules" />
      </div>
      <Up at={tEnd} style={{position: 'absolute', left: 0, right: 0, top: 640, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 18}}>
        <div style={{display: 'flex', alignItems: 'center', gap: 26}}><EarMark size={90} /><div style={{fontSize: 96, fontWeight: 700}}>Earshot</div></div>
        <div style={{fontSize: 40, color: C.sub}}>A second pair of ears for everyone who talks to your customers.</div>
        <div style={{fontSize: 30, color: C.text, marginTop: 6}}>github.com/duongnq2798/earshot · Forge app · no outside server</div>
      </Up>
      <Captions caps={caps} />
    </BG>
  );
};
