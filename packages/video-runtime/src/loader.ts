import { parse, type Node } from "acorn";
import { simple } from "acorn-walk";
import type { ComponentType } from "react";
import { transform } from "sucrase";
import type { BrollFrameProps, StatCardProps, TitleProps } from "./kit/index.ts";

export const DESIGN_MODULE = "@studio/design";
export const DESIGN_MODULES = ["react", "react/jsx-runtime", "remotion", "@studio/kit"] as const;
export const LOOK_MODULES = [...DESIGN_MODULES, DESIGN_MODULE] as const;

export type CompiledLook = { ok: true; code: string } | { ok: false; error: string };

const NETWORK = "looks have no network: use the media and tokens passed in props";
const FORBIDDEN_NAMES = new Map(
  Object.entries({
    fetch: NETWORK,
    XMLHttpRequest: NETWORK,
    WebSocket: NETWORK,
    EventSource: NETWORK,
    importScripts: NETWORK,
    eval: "eval and Function are not allowed in looks",
    Function: "eval and Function are not allowed in looks",
    Date: "Date breaks frame-exact renders: derive time from useCurrentFrame()",
    globalThis: "globalThis is not available in looks",
    window: "window is not available in looks",
    self: "self is not available in looks",
    document: "document is not available in looks",
  }),
);
const FORBIDDEN_PROPERTIES = new Map(
  Object.entries({
    constructor: "constructor access is not allowed in looks",
    ["__proto__"]: "__proto__ access is not allowed in looks",
  }),
);

export type DesignModule = {
  tokens: { colors: Record<string, string>; fonts: { display: string; body: string } };
  Captions: ComponentType;
  Title: ComponentType<TitleProps>;
  StatCard: ComponentType<StatCardProps>;
  BrollFrame: ComponentType<BrollFrameProps>;
};

export const DESIGN_EXPORTS = ["tokens", "Captions", "Title", "StatCard", "BrollFrame"] as const;

export function compileLook(source: string): CompiledLook {
  const compiled = compileModule(
    source,
    LOOK_MODULES,
    ["default"],
    () => "the look must export default a component",
  );
  if (compiled.ok && !compiled.imports.has(DESIGN_MODULE))
    return { ok: false, error: `the look must import its design system from "${DESIGN_MODULE}"` };
  return compiled.ok ? { ok: true, code: compiled.code } : compiled;
}

export function checkDesign(source: string): CompiledLook {
  const compiled = compileModule(
    source,
    DESIGN_MODULES,
    DESIGN_EXPORTS,
    (name) => `the design module must export ${name}`,
  );
  return compiled.ok ? { ok: true, code: compiled.code } : compiled;
}

type Compiled = { ok: true; code: string; imports: Set<string> } | { ok: false; error: string };

function compileModule(
  source: string,
  allowed: readonly string[],
  required: readonly string[],
  missing: (name: string) => string,
): Compiled {
  let code: string;
  try {
    code = transform(source, {
      transforms: ["typescript", "jsx", "imports"],
      jsxRuntime: "automatic",
      production: true,
    }).code;
  } catch (error) {
    return { ok: false, error: syntaxError(error) };
  }
  let found: Found;
  try {
    found = check(
      parse(code, { ecmaVersion: "latest", sourceType: "script", locations: true }),
      allowed,
    );
  } catch (error) {
    return { ok: false, error: syntaxError(error) };
  }
  if (found.rejection !== undefined) return { ok: false, error: found.rejection };
  const absent = required.find((name) => !found.exports.has(name));
  return absent
    ? { ok: false, error: missing(absent) }
    : { ok: true, code, imports: found.imports };
}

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

type Found = { exports: Set<string>; imports: Set<string>; rejection: string | undefined };

function check(program: Node, allowed: readonly string[]): Found {
  const exported = new Set<string>();
  const imported = new Set<string>();
  let rejection: string | undefined;
  const reject = (reason: string, node: { loc?: { start: { line: number } } | null }) => {
    rejection ??= node.loc ? `line ${node.loc.start.line}: ${reason}` : reason;
  };
  simple(program, {
    Identifier(node) {
      const reason = FORBIDDEN_NAMES.get(node.name);
      if (reason) reject(reason, node);
    },
    MemberExpression(node) {
      if (node.computed || node.property.type !== "Identifier") return;
      const property = node.property.name;
      if (
        node.object.type === "Identifier" &&
        node.object.name === "Math" &&
        property === "random"
      ) {
        reject("Math.random breaks frame-exact renders: use random(seed) from remotion", node);
      }
      const reason = FORBIDDEN_PROPERTIES.get(property);
      if (reason) reject(reason, node);
    },
    AssignmentExpression(node) {
      const target = node.left;
      if (
        target.type === "MemberExpression" &&
        target.object.type === "Identifier" &&
        target.object.name === "exports" &&
        target.property.type === "Identifier"
      ) {
        exported.add(target.property.name);
      }
    },
    ImportExpression(node) {
      reject("looks cannot import modules at runtime", node);
    },
    CallExpression(node) {
      if (node.callee.type !== "Identifier" || node.callee.name !== "require") return;
      const [name] = node.arguments;
      if (
        name?.type !== "Literal" ||
        typeof name.value !== "string" ||
        !allowed.includes(name.value)
      ) {
        const shown = name?.type === "Literal" ? JSON.stringify(name.value) : "a computed module";
        return reject(`${shown} cannot be imported: only ${allowed.join(", ")} can be`, node);
      }
      imported.add(name.value);
    },
  });
  return { exports: exported, imports: imported, rejection };
}

function syntaxError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  const position = /\((\d+):(\d+)\)/.exec(message);
  return position ? `line ${position[1]}: ${message.replace(position[0], "").trim()}` : message;
}
