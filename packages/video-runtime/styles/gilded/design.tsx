import { panelStyle, reelType, useHeadlineBox, ramp, type ReelPanelProps } from "@studio/kit";

export const tokens = {
  colors: { paper: "#17120F", text: "#FFF6DE", accent: "#FFD178" },
  fonts: { display: "Playfair Display", body: "Literata" },
};
const { colors } = tokens;

function Panel({ box, children, kind, timeMs }: ReelPanelProps) {
  return (
    <div style={{ ...panelStyle(box), color: colors.text }}>
      <span
        style={{
          position: "absolute",
          top: -92,
          left: -16,
          fontFamily: tokens.fonts.display,
          color: colors.accent,
          fontSize: 164,
          opacity: 0.64,
        }}
      >
        {kind === "title" ? "“" : ""}
      </span>
      {children}
      <div
        style={{
          position: "absolute",
          bottom: -26,
          width: box.width * (0.14 + 0.22 * ramp(timeMs, 900)),
          height: 4,
          backgroundColor: colors.accent,
        }}
      />
    </div>
  );
}

const type = reelType({
  ...tokens,
  weight: 650,
  useBox: useHeadlineBox,
  Panel,
  captionWords: 5,
});
export const Title = type.Title;
export const StatCard = type.StatCard;
export const Points = type.Points;
export const BrollFrame = type.BrollFrame;
export const Captions = type.Captions;
