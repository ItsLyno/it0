import { Switch as SwitchPrimitive } from "@base-ui/react/switch";
import { useState } from "react";

import { cn } from "~/lib/utils";

function Switch({
  className,
  size = "default",
  mixed = false,
  onCheckedChange,
  ...props
}: SwitchPrimitive.Root.Props & { size?: "default" | "sm"; mixed?: boolean }) {
  const [hasInteracted, setHasInteracted] = useState(false);

  return (
    <SwitchPrimitive.Root
      className={cn(
        "t-toggle relative peer inline-flex shrink-0 cursor-pointer items-center rounded-full p-[2px] outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background data-checked:bg-primary data-checked:focus-visible:ring-primary-foreground data-checked:focus-visible:ring-offset-ring data-unchecked:bg-black/10 data-unchecked:shadow-[inset_0_6px_12px_rgba(0,0,0,0.02),inset_0_0.75px_0.75px_rgba(0,0,0,0.02),inset_0_0.25px_0.25px_rgba(0,0,0,0.04)] dark:data-unchecked:bg-white/10 data-disabled:cursor-not-allowed data-disabled:opacity-50 data-[mixed]:bg-black/10 dark:data-[mixed]:bg-white/10 forced-colors:border forced-colors:p-px forced-colors:data-checked:bg-[Highlight]",
        hasInteracted && "is-init",
        size === "sm" ? "h-4 w-10 [--toggle-travel:14px]" : "h-5 w-[50px] [--toggle-travel:18px]",
        className,
      )}
      data-size={size}
      data-slot="switch"
      data-mixed={mixed ? "" : undefined}
      onCheckedChange={(nextChecked, eventDetails) => {
        setHasInteracted(true);
        onCheckedChange?.(nextChecked, eventDetails);
      }}
      // Base UI overwrites aria-checked even with undefined; pass it only for mixed state.
      {...(mixed ? { "aria-checked": "mixed" as const } : {})}
      {...props}
    >
      <SwitchPrimitive.Thumb
        className={cn(
          "t-toggle-thumb pointer-events-none block rounded-full ring-0 bg-background data-checked:bg-primary-foreground shadow-[0_6px_12px_-3px_rgba(0,0,0,0.06),0_3px_6px_-1px_rgba(0,0,0,0.06),0_1px_2px_rgba(0,0,0,0.04),0_0.5px_0.5px_rgba(0,0,0,0.08)] forced-colors:bg-[CanvasText]! forced-colors:data-checked:bg-[HighlightText]!",
          size === "sm" ? "h-3 w-[22px]" : "h-4 w-7",
          mixed &&
            "translate-x-[calc(var(--toggle-travel)/2)] opacity-70 data-checked:translate-x-[calc(var(--toggle-travel)/2)]",
        )}
        data-slot="switch-thumb"
      />
    </SwitchPrimitive.Root>
  );
}

export { Switch };
