import {Composition} from 'remotion';
import {EarshotDemo, totalFrames} from './Video';
import {FPS} from './theme';
import {Thumb} from './Thumb';

export const RemotionRoot = () => (
  <>
  <Composition id="EarshotDemo" component={EarshotDemo} durationInFrames={totalFrames()} fps={FPS} width={1920} height={1080} />
  <Composition id="Thumb" component={Thumb} durationInFrames={60} fps={FPS} width={1500} height={1000} />
  </>
);
