import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import { withVideoStyle } from "@t3tools/client-runtime/video-stage";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { create } from "zustand";

type ChosenStyle = { readonly id: string; readonly told: boolean };
type VideoStylesState = {
  readonly openFor: string | null;
  readonly chosen: Readonly<Record<string, ChosenStyle>>;
};

const useStore = create<VideoStylesState>()(() => ({ openFor: null, chosen: {} }));

const choose = (key: string, style: ChosenStyle | null) =>
  useStore.setState(({ chosen: { [key]: _, ...others } }) => ({
    chosen: style === null ? others : { ...others, [key]: style },
  }));

export function openVideoStyles(threadRef: ScopedThreadRef) {
  useStore.setState({ openFor: scopedThreadKey(threadRef) });
}

/** The style a thread's videos are made in: picked in the composer, told to the agent once. */
export function useVideoStyles(threadRef: ScopedThreadRef) {
  const key = scopedThreadKey(threadRef);
  return {
    isOpen: useStore(({ openFor }) => openFor === key),
    chosen: useStore(({ chosen }) => chosen[key]?.id ?? null),
    setOpen: (open: boolean) => useStore.setState({ openFor: open ? key : null }),
    choose: (id: string | null) => choose(key, id === null ? null : { id, told: false }),
    markTold: () => {
      const style = useStore.getState().chosen[key];
      if (style) choose(key, { ...style, told: true });
    },
  };
}

/** Adds a newly picked style to an outgoing message; a command keeps its exact text. */
export function tellVideoStyle(threadRef: ScopedThreadRef, prompt: string): string {
  const key = scopedThreadKey(threadRef);
  const style = useStore.getState().chosen[key];
  if (!style || style.told || prompt.trimStart().startsWith("/")) return prompt;
  choose(key, { ...style, told: true });
  return withVideoStyle(prompt, style.id);
}
