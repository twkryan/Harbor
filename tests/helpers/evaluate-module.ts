import { readFileSync } from "node:fs";
import ts from "typescript";
import * as React from "react";
import * as jsx from "react/jsx-runtime";

/**
 * Evaluates one source module with the imports a test lists (React is given). Any other import
 * fails loudly, so a new dependency of the module shows up here instead of as `undefined`.
 */
export function evaluateModule(
  file: string,
  mocks: Record<string, unknown>,
  source: string = readFileSync(file, "utf8"),
): Record<string, any> {
  const code = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX,
    },
  }).outputText;
  const exports: Record<string, any> = {};
  new Function("require", "exports", code)((name: string) => {
    if (name === "react") return React;
    if (name === "react/jsx-runtime") return jsx;
    if (name in mocks) return mocks[name];
    throw new Error(`Unexpected import ${name} in ${file}`);
  }, exports);
  return exports;
}

const nothing = () => null;
const quiet = new Proxy({}, { get: () => nothing, has: () => true });

/** Imports for a page of which only a part matters: what is not listed draws and does nothing. */
export const quietImports = (known: Record<string, unknown>): Record<string, unknown> =>
  new Proxy(known, { get: (all, name: string) => all[name] ?? quiet, has: () => true });
