import {AbsoluteFill} from 'remotion';
import {C, FONT} from './theme';
import {EarMark} from './Cards';

// Devpost thumbnail, 3:2. Shown small in the gallery, so few words and large type.
export const Thumb = () => (
  <AbsoluteFill style={{background: `radial-gradient(1200px 900px at 25% 30%, ${C.ink2}, ${C.ink})`, fontFamily: FONT, color: C.text, padding: '84px 96px'}}>
    <div style={{color: C.amber, fontWeight: 700, fontSize: 30, letterSpacing: 4}}>A FORGE APP FOR JIRA SERVICE MANAGEMENT</div>
    <div style={{display: 'flex', alignItems: 'center', gap: 30, marginTop: 34}}>
      <EarMark size={120} />
      <div style={{fontSize: 150, fontWeight: 700, letterSpacing: -3, lineHeight: 1}}>Earshot</div>
    </div>
    <div style={{fontSize: 50, color: C.sub, marginTop: 30, maxWidth: 1250, lineHeight: 1.2}}>Catches the replies your customers never saw.</div>
    <div style={{display: 'flex', alignItems: 'center', gap: 34, marginTop: 70}}>
      <div style={{background: '#FFF4C2', color: '#3B2F00', borderRadius: 18, padding: '26px 34px', width: 640, boxShadow: '0 20px 50px rgba(0,0,0,0.4)'}}>
        <div style={{fontSize: 24, fontWeight: 700, color: '#7A5B00', letterSpacing: 1}}>INTERNAL NOTE · AGENT</div>
        <div style={{fontSize: 36, marginTop: 10, lineHeight: 1.25}}>Hi Dana, the export is fixed. Please try again.</div>
      </div>
      <div style={{fontSize: 60, color: C.amber}}>→</div>
      <div style={{border: `3px solid ${C.red}`, color: C.text, borderRadius: 18, padding: '24px 30px', fontSize: 38, fontWeight: 600, lineHeight: 1.25, maxWidth: 420}}>
        Dana won't see this: it's an internal note
      </div>
    </div>
    <div style={{position: 'absolute', left: 96, bottom: 70, fontSize: 30, color: C.sub}}>
      Warning in seconds · One-click public reply · The customer's view · Rovo agent · Runs on Atlassian
    </div>
  </AbsoluteFill>
);
