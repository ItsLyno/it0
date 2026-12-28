import { panelStyle, reelType, useHeadlineBox, ramp, type ReelPanelProps } from "@studio/kit";

export const tokens = {
  colors: { paper: "#290812", text: "#FFEEE1", accent: "#FFD38F" },
  fonts: { display: "Prata", body: "Onest" },
};
const { colors } = tokens;

function Panel({ box, children, timeMs }: ReelPanelProps) {
  return (
    <div
      style={{
        ...panelStyle(box),
        color: colors.text,
        transform: `translateY(${12 * (1 - ramp(timeMs, 360))}px)`,
      }}
    >
      <div
        style={{
          position: "absolute",
          inset: "-50px -24px -35px",
          background: "linear-gradient(135deg,#FFFFFF21,#FFFFFF04)",
          borderRadius: 46,
          border: "2px solid #F9D8AF66",
          boxShadow: "inset 4px 4px 14px #FFFFFF0F,0 30px 60px #16000755",
        }}
      />
      <div
        style={{
          position: "absolute",
          top: -26,
          width: 90,
          height: 7,
          borderRadius: 6,
          background: "#FFDBBD77",
        }}
      />
      {children}
    </div>
  );
}

const type = reelType({
  ...tokens,
  weight: 400,
  useBox: useHeadlineBox,
  Panel,
  captionInPanel: true,
  captionWords: 4,
  lineStyle: (index) => ({ color: index === 1 ? colors.accent : colors.text }),
});
export const Title = type.Title;
export const StatCard = type.StatCard;
export const Points = type.Points;
export const BrollFrame = type.BrollFrame;
export const Captions = type.Captions;
