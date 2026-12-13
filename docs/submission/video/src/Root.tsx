import {Composition} from 'remotion';
import {EarshotDemo, totalFrames} from './Video';
import {FPS} from './theme';

export const RemotionRoot = () => (
  <Composition id="EarshotDemo" component={EarshotDemo} durationInFrames={totalFrames()} fps={FPS} width={1920} height={1080} />
);
