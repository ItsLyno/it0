import { Composition, registerRoot, type CalculateMetadataFunction } from "remotion";
import { holdRenderUntilFontsLoad } from "./fonts.ts";
import { framesOf } from "./LookFrame.tsx";
import { MarkedFrame, type MarkedFrameProps } from "./MarkedFrame.tsx";

holdRenderUntilFontsLoad();

const metadata: CalculateMetadataFunction<MarkedFrameProps> = ({ props }) => ({
  fps: props.timeline.fps,
  width: props.timeline.width,
  height: props.timeline.height,
  durationInFrames: framesOf(props.timeline),
});

function Root() {
  return (
    <Composition
      id="look"
      component={MarkedFrame}
      calculateMetadata={metadata}
      defaultProps={{} as MarkedFrameProps}
      width={1080}
      height={1920}
      fps={30}
      durationInFrames={1}
    />
  );
}

registerRoot(Root);
