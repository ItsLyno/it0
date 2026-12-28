import { BookmarkIcon, CaptionsIcon, FolderIcon, LayersIcon, SwatchBookIcon } from "lucide-react";
import { useGT } from "gt-react";
import type { ReactNode } from "react";

import { cn } from "~/lib/utils";
import { SharedTooltipTrigger } from "../../ui/shared-tooltip";

export type VideoEditorTab = "library" | "captions" | "scenes" | "styles" | "marks";

export function VideoEditorRail(props: {
  readonly activeTab: VideoEditorTab | null;
  readonly marksCount: number;
  readonly onSelectTab: (tab: VideoEditorTab) => void;
}) {
  const gt = useGT();
  const items: ReadonlyArray<{
    readonly id: VideoEditorTab;
    readonly label: string;
    readonly icon: ReactNode;
    readonly badge?: number | undefined;
  }> = [
    { id: "library", label: gt`Library`, icon: <FolderIcon className="size-4" /> },
    { id: "captions", label: gt`Captions`, icon: <CaptionsIcon className="size-4" /> },
    { id: "scenes", label: gt`Scenes & overlays`, icon: <LayersIcon className="size-4" /> },
    { id: "styles", label: gt`Styles`, icon: <SwatchBookIcon className="size-4" /> },
    {
      id: "marks",
      label: gt`Marks`,
      icon: <BookmarkIcon className="size-4" />,
      badge: props.marksCount > 0 ? props.marksCount : undefined,
    },
  ];

  return (
    <nav
      aria-label={gt`Editor panels`}
      className="flex w-12 shrink-0 flex-col items-center gap-1 border-r border-border/70 bg-sidebar py-2"
    >
      {items.map((item) => {
        const active = props.activeTab === item.id;
        return (
          <SharedTooltipTrigger
            key={item.id}
            label={item.label}
            side="right"
            render={
              <button
                type="button"
                aria-label={item.label}
                aria-pressed={active}
                onClick={() => props.onSelectTab(item.id)}
                className={cn(
                  "relative flex size-9 items-center justify-center rounded-lg outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
                  active
                    ? "bg-accent text-foreground"
                    : "text-muted-foreground hover:bg-accent/60 hover:text-foreground",
                )}
              />
            }
          >
            {item.icon}
            {item.badge !== undefined ? (
              <span className="absolute top-1 end-1 flex size-3.5 items-center justify-center rounded-full bg-info font-medium text-4xs text-white tabular-nums">
                {item.badge}
              </span>
            ) : null}
          </SharedTooltipTrigger>
        );
      })}
    </nav>
  );
}
