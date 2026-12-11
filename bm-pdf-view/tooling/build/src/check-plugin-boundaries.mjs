#!/usr/bin/env node

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { parseAst } from 'rolldown/parseAst';

const PLUGIN_ROOT = /^@bm-pdf-view\/plugin-[^/]+$/;
const PLUGIN_PACKAGE = /^(@bm-pdf-view\/plugin-[^/]+)(?:\/(.+))?$/;
/** The source tree, with its `plugin/` and `framework/` groups. */
const TREES = ['packages'];

/** A group's directory in each tree: `plugin` or `framework`. */
function groupRoots(repoRoot, group) {
  return TREES.map((tree) => path.join(repoRoot, tree, group));
}
const SOURCE_EXTENSIONS = ['.ts', '.tsx', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs'];
const IMPLEMENTATION_MODULE = /(?:^|\/)(?:[^/]+\.plugin|controller|connect)$/;

function normalize(file) {
  return file.split(path.sep).join('/');
}

function sourceFilesUnder(root) {
  if (!fs.existsSync(root)) return [];
  const files = [];
  const visit = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === 'dist' || entry.name === 'node_modules' || entry.name === '__tests__') {
        continue;
      }
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name !== 'test' && entry.name !== 'tests') visit(full);
        continue;
      }
      if (!SOURCE_EXTENSIONS.includes(path.extname(entry.name))) continue;
      if (/\.(?:test|spec)\.[cm]?[jt]sx?$/.test(entry.name)) continue;
      if (/\.d\.[cm]?ts$/.test(entry.name)) continue;
      files.push(full);
    }
  };
  visit(root);
  return files;
}

/**
 * The file's ESTree AST (oxc, through rolldown), with its text kept for
 * positions. TypeScript 7 has no JS compiler API, and oxc reads TS/TSX.
 */
function parse(file) {
  const text = fs.readFileSync(file, 'utf8');
  const ext = path.extname(file);
  const lang = ext.endsWith('x') ? (ext.includes('j') ? 'jsx' : 'tsx') : ext.includes('j') ? 'js' : 'ts';
  const program = parseAst(text, { lang, sourceType: 'module' }, file);
  return { file, text, statements: program.body, program };
}

const isStringLiteral = (node) => node?.type === 'Literal' && typeof node.value === 'string';

function importIsTypeOnly(node) {
  if (node.importKind === 'type') return true;
  const specifiers = node.specifiers ?? [];
  // A side-effect import (`import './x'`) loads the module.
  if (specifiers.length === 0) return false;
  return specifiers.every((s) => s.type === 'ImportSpecifier' && s.importKind === 'type');
}

function exportIsTypeOnly(node) {
  if (node.exportKind === 'type') return true;
  if (node.type !== 'ExportNamedDeclaration') return false;
  const specifiers = node.specifiers ?? [];
  return specifiers.length > 0 && specifiers.every((s) => s.exportKind === 'type');
}

const isReexport = (node) =>
  (node.type === 'ExportNamedDeclaration' || node.type === 'ExportAllDeclaration') &&
  isStringLiteral(node.source);

/** Every AST node under `node`, depth first. */
function walk(node, visit) {
  if (!node || typeof node.type !== 'string') return;
  visit(node);
  for (const key of Object.keys(node)) {
    if (key === 'parent') continue;
    const value = node[key];
    if (Array.isArray(value)) {
      for (const child of value) if (child && typeof child === 'object') walk(child, visit);
    } else if (value && typeof value === 'object' && typeof value.type === 'string') {
      walk(value, visit);
    }
  }
}

function moduleReferences(source) {
  const references = [];
  const add = (node, specifier, typeOnly) => {
    references.push({ node, specifier, typeOnly });
  };
  walk(source.program, (node) => {
    if (node.type === 'ImportDeclaration' && isStringLiteral(node.source)) {
      add(node.source, node.source.value, importIsTypeOnly(node));
    } else if (isReexport(node)) {
      add(node.source, node.source.value, exportIsTypeOnly(node));
    } else if (node.type === 'ImportExpression' && isStringLiteral(node.source)) {
      add(node.source, node.source.value, false);
    } else if (
      node.type === 'CallExpression' &&
      node.callee.type === 'Identifier' &&
      node.callee.name === 'require' &&
      node.arguments.length === 1 &&
      isStringLiteral(node.arguments[0])
    ) {
      add(node.arguments[0], node.arguments[0].value, false);
    }
  });
  return references;
}

function position(source, node) {
  const before = source.text.slice(0, node.start);
  const line = before.split('\n').length;
  const column = node.start - (before.lastIndexOf('\n') + 1) + 1;
  return { line, column };
}

function resolveRelative(fromFile, specifier) {
  if (!specifier.startsWith('.')) return null;
  const unresolved = path.resolve(path.dirname(fromFile), specifier);
  const extension = path.extname(unresolved);
  const candidates = [unresolved];
  if (extension === '.js' || extension === '.jsx' || extension === '.mjs' || extension === '.cjs') {
    const stem = unresolved.slice(0, -extension.length);
    candidates.push(...SOURCE_EXTENSIONS.map((suffix) => `${stem}${suffix}`));
  } else if (!extension) {
    candidates.push(...SOURCE_EXTENSIONS.map((suffix) => `${unresolved}${suffix}`));
    candidates.push(...SOURCE_EXTENSIONS.map((suffix) => path.join(unresolved, `index${suffix}`)));
  }
  return candidates.find((candidate) => fs.existsSync(candidate) && fs.statSync(candidate).isFile()) ?? null;
}

function runtimeRootReexports(source) {
  const roots = new Set();
  for (const statement of source.statements) {
    if (isReexport(statement) && PLUGIN_ROOT.test(statement.source.value) && !exportIsTypeOnly(statement)) {
      roots.add(statement.source.value);
    }
  }
  return roots;
}

function implementationRootImports(source) {
  const roots = runtimeRootReexports(source);
  for (const statement of source.statements) {
    if (
      statement.type !== 'ImportDeclaration' ||
      !isStringLiteral(statement.source) ||
      !PLUGIN_ROOT.test(statement.source.value) ||
      importIsTypeOnly(statement)
    ) {
      continue;
    }
    // The opt-in is importing the plugin factory (`xPlugin`) by its local name.
    if (
      statement.specifiers.some(
        (s) => s.type === 'ImportSpecifier' && s.importKind !== 'type' && s.local.name.endsWith('Plugin'),
      )
    ) {
      roots.add(statement.source.value);
    }
  }
  return roots;
}

function publicContractChecks(repoRoot, violations) {
  for (const pluginRoot of groupRoots(repoRoot, 'plugin')) contractChecksUnder(pluginRoot, violations);
}

function contractChecksUnder(pluginRoot, violations) {
  if (!fs.existsSync(pluginRoot)) return;
  for (const entry of fs.readdirSync(pluginRoot, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const packageRoot = path.join(pluginRoot, entry.name);
    const manifestFile = path.join(packageRoot, 'package.json');
    if (!fs.existsSync(manifestFile)) continue;
    const manifest = JSON.parse(fs.readFileSync(manifestFile, 'utf8'));
    const contractEntry = manifest.exports?.['./contract'];
    if (contractEntry !== './src/contract.ts') {
      violations.push({
        file: manifestFile,
        line: 1,
        column: 1,
        message: 'plugin packages must export "./contract" from "./src/contract.ts"',
      });
      continue;
    }
    const indexFile = path.join(packageRoot, 'src', 'index.ts');
    const contractFile = path.join(packageRoot, 'src', 'contract.ts');
    if (!fs.existsSync(contractFile)) {
      violations.push({
        file: contractFile,
        line: 1,
        column: 1,
        message: 'declared plugin contract entry does not exist',
      });
      continue;
    }
    if (!fs.existsSync(indexFile)) continue;
    const indexSource = parse(indexFile);
    const exposesContract = indexSource.statements.some(
      (statement) =>
        isReexport(statement) && statement.source.value === './contract' && !exportIsTypeOnly(statement),
    );
    if (!exposesContract) {
      violations.push({
        file: indexFile,
        line: 1,
        column: 1,
        message: 'plugin implementation entry must re-export "./contract" to preserve its public API',
      });
    }

    const contractEntries = [contractFile];
    const hostEntry = manifest.exports?.['./contract/host'];
    if (hostEntry) {
      if (hostEntry !== './src/host-contract.ts') {
        violations.push({
          file: manifestFile,
          line: 1,
          column: 1,
          message: 'plugin host contracts must export from "./src/host-contract.ts"',
        });
      } else {
        const hostFile = path.resolve(packageRoot, hostEntry);
        if (!fs.existsSync(hostFile)) {
          violations.push({
            file: hostFile,
            line: 1,
            column: 1,
            message: 'declared plugin host-contract entry does not exist',
          });
        } else {
          contractEntries.push(hostFile);
        }
      }
    }
    for (const entryFile of contractEntries) {
      checkContractClosure(entryFile, violations);
    }

    // A plugin's commands read capabilities through their contracts, so the
    // entry stops short of the implementation, as a contract does. That is
    // what lets the standard commands name a plugin without bringing it in.
    const commandsEntry = manifest.exports?.['./commands'];
    if (commandsEntry) {
      const commandsFile = path.resolve(packageRoot, 'src', 'commands.ts');
      if (commandsEntry !== './src/commands.ts') {
        violations.push({
          file: manifestFile,
          line: 1,
          column: 1,
          message: 'plugin commands entries must export from "./src/commands.ts"',
        });
      } else if (!fs.existsSync(commandsFile)) {
        violations.push({
          file: commandsFile,
          line: 1,
          column: 1,
          message: 'declared plugin commands entry does not exist',
        });
      } else {
        checkContractClosure(commandsFile, violations, 'commands');
      }
    }
  }
}

function checkContractClosure(entryFile, violations, kind = 'contract') {
  const entrySource = parse(entryFile);
  walk(entrySource.program, (node) => {
    if (
      node.type === 'CallExpression' &&
      ((node.callee.type === 'Identifier' && node.callee.name === 'createCapabilityToken') ||
        (node.callee.type === 'MemberExpression' &&
          !node.callee.computed &&
          node.callee.property.name === 'createCapabilityToken'))
    ) {
      const { line, column } = position(entrySource, node.callee);
      violations.push({
        file: entryFile,
        line,
        column,
        message: 'contract entries must re-export or narrow the package token, never create a second token',
      });
    }
  });

  const pending = [entryFile];
  const seen = new Set();
  while (pending.length > 0) {
    const file = pending.pop();
    if (!file || seen.has(file) || !fs.existsSync(file)) continue;
    seen.add(file);
    const source = parse(file);
    for (const reference of moduleReferences(source)) {
      if (reference.typeOnly) continue;
      const target = resolveRelative(file, reference.specifier);
      if (!target) continue;
      const moduleName = normalize(target).replace(/\.[^.]+$/, '');
      if (IMPLEMENTATION_MODULE.test(moduleName)) {
        const { line, column } = position(source, reference.node);
        violations.push({
          file,
          line,
          column,
          message: `${kind} runtime graph reaches implementation module "${reference.specifier}"`,
        });
        continue;
      }
      pending.push(target);
    }
  }
}

function importBoundaryChecks(repoRoot, violations) {
  const pluginRoots = groupRoots(repoRoot, 'plugin');
  for (const file of pluginRoots.flatMap((pluginRoot) => sourceFilesUnder(pluginRoot))) {
    const source = parse(file);
    for (const reference of moduleReferences(source)) {
      const match = PLUGIN_PACKAGE.exec(reference.specifier);
      if (!match || (match[2] && match[2] !== 'internal')) continue;
      const { line, column } = position(source, reference.node);
      violations.push({
        file,
        line,
        column,
        message: `plugin source imports implementation entry "${reference.specifier}"; use /contract, /contract/host, or a named helper entry`,
      });
    }
  }

  const frameworkRoots = groupRoots(repoRoot, 'framework');
  for (const file of frameworkRoots.flatMap((frameworkRoot) => sourceFilesUnder(frameworkRoot))) {
    const source = parse(file);
    const owned = runtimeRootReexports(source);
    for (const reference of moduleReferences(source)) {
      const match = PLUGIN_PACKAGE.exec(reference.specifier);
      if (!match || (match[2] && match[2] !== 'internal') || owned.has(match[1])) continue;
      const { line, column } = position(source, reference.node);
      violations.push({
        file,
        line,
        column,
        message: `framework source imports sibling implementation entry "${reference.specifier}"; use its contract or a named helper entry`,
      });
    }
  }

  const groupedRoots = [...pluginRoots, ...frameworkRoots];
  const otherSourceRoots = [...TREES, 'examples'].map((part) => path.join(repoRoot, part));
  for (const sourceRoot of otherSourceRoots) {
    for (const file of sourceFilesUnder(sourceRoot)) {
      if (groupedRoots.some((root) => file === root || file.startsWith(`${root}${path.sep}`))) {
        continue;
      }
      const source = parse(file);
      const implementationOptIns = implementationRootImports(source);
      for (const reference of moduleReferences(source)) {
        const match = PLUGIN_PACKAGE.exec(reference.specifier);
        if (!match || (match[2] && match[2] !== 'internal')) continue;
        if (!match[2] && implementationOptIns.has(match[1])) continue;
        const { line, column } = position(source, reference.node);
        violations.push({
          file,
          line,
          column,
          message: `consumer source imports implementation entry "${reference.specifier}" without opting in via its plugin factory; use its contract or a named helper entry`,
        });
      }
    }
  }
}

export function checkPluginBoundaries({ repoRoot = process.cwd() } = {}) {
  const violations = [];
  publicContractChecks(repoRoot, violations);
  importBoundaryChecks(repoRoot, violations);
  return violations.sort(
    (a, b) =>
      a.file.localeCompare(b.file) || a.line - b.line || a.column - b.column ||
      a.message.localeCompare(b.message),
  );
}

export function formatViolations(violations, repoRoot = process.cwd()) {
  return violations
    .map(({ file, line, column, message }) => {
      const shown = normalize(path.relative(repoRoot, file));
      return `  ${shown}:${line}:${column}  ${message}`;
    })
    .join('\n');
}

const isCli = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isCli) {
  const repoRoot = process.cwd();
  const violations = checkPluginBoundaries({ repoRoot });
  if (violations.length > 0) {
    console.error(`Plugin boundary check failed (${violations.length}):\n${formatViolations(violations, repoRoot)}`);
    process.exitCode = 1;
  } else {
    console.log('Plugin boundary check passed.');
  }
}
