import type { ComponentType } from "react";
import type { BrollFrameProps, StatCardProps, TitleProps } from "./kit/props.ts";

export type DesignModule = {
  tokens: { colors: Record<string, string>; fonts: { display: string; body: string } };
  Captions: ComponentType;
  Title: ComponentType<TitleProps>;
  StatCard: ComponentType<StatCardProps>;
  BrollFrame: ComponentType<BrollFrameProps>;
};

export function loadLook<P extends object>(
  code: string,
  modules: Record<string, unknown>,
): ComponentType<P> {
  const look = run<{ default?: ComponentType<P> }>(code, modules);
  if (typeof look.default !== "function")
    throw new Error("the look must export default a component");
  return look.default;
}

export function loadDesign(code: string, modules: Record<string, unknown>): DesignModule {
  const design = run<DesignModule>(code, modules);
  if (typeof design.tokens !== "object" || design.tokens === null)
    throw new Error("the design module must export tokens as an object");
  return {
    ...design,
    tokens: design.tokens,
    Captions: component(design.Captions, "Captions"),
    Title: component(design.Title, "Title"),
    StatCard: component(design.StatCard, "StatCard"),
    BrollFrame: component(design.BrollFrame, "BrollFrame"),
  };
}

function component<P>(value: ComponentType<P> | undefined, name: string): ComponentType<P> {
  if (typeof value !== "function")
    throw new Error(`the design module must export ${name} as a component`);
  return value;
}

function run<T>(code: string, modules: Record<string, unknown>): Partial<T> {
  const module = { exports: {} as Partial<T> };
  const require = (name: string) => {
    if (!(name in modules)) throw new Error(`module "${name}" is not available in looks`);
    return modules[name];
  };
  new Function("require", "module", "exports", code)(require, module, module.exports);
  return module.exports;
}
