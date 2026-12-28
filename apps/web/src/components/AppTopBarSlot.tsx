import { createContext, useContext, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

interface AppTopBarSlotContextValue {
  readonly rightSlot: HTMLDivElement | null;
  readonly setRightSlot: (node: HTMLDivElement | null) => void;
}

const AppTopBarSlotContext = createContext<AppTopBarSlotContextValue | null>(null);

export function AppTopBarSlotProvider({ children }: { readonly children: ReactNode }) {
  const [rightSlot, setRightSlot] = useState<HTMLDivElement | null>(null);
  return (
    <AppTopBarSlotContext value={{ rightSlot, setRightSlot }}>{children}</AppTopBarSlotContext>
  );
}

export function useAppTopBarRightSlotSetter() {
  const context = useContext(AppTopBarSlotContext);
  return context?.setRightSlot ?? null;
}

export function AppTopBarRightPortal({ children }: { readonly children: ReactNode }) {
  const context = useContext(AppTopBarSlotContext);
  if (!context?.rightSlot) return null;
  return createPortal(children, context.rightSlot);
}
