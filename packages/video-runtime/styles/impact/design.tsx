import { panelStyle, reelType, useHeadlineBox, ramp, type ReelPanelProps } from "@studio/kit";

export const tokens = {
  colors: { paper: "#101117", text: "#F8F9FF", accent: "#619BFF" },
  fonts: { display: "Dela Gothic One", body: "Rubik" },
};
const { colors } = tokens;

function Panel({ box, children, timeMs }: ReelPanelProps) {
  const strike = 1 - ramp(timeMs, 150);
  return (
    <div
      style={{
        ...panelStyle(box),
        color: colors.text,
        transform: `scale(${1 + 0.045 * strike}) rotate(-2deg)`,
        textShadow: "0 9px 0 #0C36C0",
      }}
    >
      {children}
    </div>
  );
}

const type = reelType({
  ...tokens,
  weight: 400,
  useBox: useHeadlineBox,
  Panel,
  caps: true,
  captionWords: 1,
  captionColor: "#BDD9FF",
  lineStyle: (index) => ({ color: index % 2 === 0 ? colors.accent : colors.text }),
});
export const Title = type.Title;
export const StatCard = type.StatCard;
export const Points = type.Points;
export const BrollFrame = type.BrollFrame;
export const Captions = type.Captions;
