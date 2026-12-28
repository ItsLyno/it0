import {
  panelStyle,
  reelType,
  useHeadlineBox,
  Ink,
  Stroke,
  ramp,
  sketchLine,
  sketchLoop,
  type ReelPanelProps,
} from "@studio/kit";

export const tokens = {
  colors: { paper: "#FAEED6", text: "#202C43", accent: "#B43A23" },
  fonts: { display: "Neucha", body: "Golos Text" },
};
const { colors } = tokens;

function Panel({ box, children, kind, timeMs }: ReelPanelProps) {
  const shown = ramp(timeMs, 520);
  return (
    <div style={{ ...panelStyle(box), color: colors.text }}>
      <Ink>
        <Stroke
          d={
            kind === "stat"
              ? sketchLoop({ x: 0, y: -16, width: box.width, height: box.height * 0.68 }, 4)
              : sketchLine([0, box.height + 12], [box.width, box.height - 2], 3, 14)
          }
          width={13}
          color={colors.accent}
          shown={shown}
        />
      </Ink>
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
  captionColor: "#FFDC64",
  captionStyle: { backgroundColor: "#202C43", lineHeight: 1.32 },
});
export const Title = type.Title;
export const StatCard = type.StatCard;
export const Points = type.Points;
export const BrollFrame = type.BrollFrame;
export const Captions = type.Captions;
