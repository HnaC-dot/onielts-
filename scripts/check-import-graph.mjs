import path from "node:path";
import ts from "typescript";

const project = process.cwd();
const sourceRoot = path.join(project, "src");
const configPath = path.join(project, "tsconfig.json");
const config = ts.readConfigFile(configPath, ts.sys.readFile);
if (config.error) throw new Error(ts.flattenDiagnosticMessageText(config.error.messageText, "\n"));
const { options, errors } = ts.parseJsonConfigFileContent(config.config, ts.sys, project);
if (errors.length) throw new Error(ts.flattenDiagnosticMessageText(errors[0].messageText, "\n"));

const files = ts.sys.readDirectory(sourceRoot, [".ts", ".tsx"], undefined, undefined)
  .filter((file) => !file.endsWith(".d.ts"))
  .sort();
const graph = new Map(files.map((file) => [file, new Set()]));
const resolutionCache = ts.createModuleResolutionCache(project, (file) => file, options);
const unresolved = [];
let nonliteralImports = 0;

function moduleSpecifier(node) {
  if (ts.isImportDeclaration(node)) {
    const clause = node.importClause;
    const binding = clause?.namedBindings;
    const typeOnly = clause?.isTypeOnly || (!clause?.name && binding && ts.isNamedImports(binding)
      && binding.elements.length > 0 && binding.elements.every((item) => item.isTypeOnly));
    return typeOnly ? undefined : node.moduleSpecifier;
  }
  if (ts.isExportDeclaration(node)) {
    const clause = node.exportClause;
    const typeOnly = node.isTypeOnly || (clause && ts.isNamedExports(clause)
      && clause.elements.length > 0 && clause.elements.every((item) => item.isTypeOnly));
    return typeOnly ? undefined : node.moduleSpecifier;
  }
  if (ts.isImportEqualsDeclaration(node) && !node.isTypeOnly && ts.isExternalModuleReference(node.moduleReference)) {
    return node.moduleReference.expression;
  }
  if (ts.isCallExpression(node) && (node.expression.kind === ts.SyntaxKind.ImportKeyword
    || (ts.isIdentifier(node.expression) && node.expression.text === "require"))) {
    const argument = node.arguments[0];
    if (!argument || !ts.isStringLiteralLike(argument)) nonliteralImports++;
    return argument;
  }
}

const display = (file) => path.relative(project, file);
for (const file of files) {
  const source = ts.createSourceFile(file, ts.sys.readFile(file), ts.ScriptTarget.Latest, true);
  function visit(node) {
    const specifier = moduleSpecifier(node);
    if (specifier && ts.isStringLiteralLike(specifier)) {
      const name = specifier.text;
      if (name.startsWith(".") || name.startsWith("@/")) {
        const target = ts.resolveModuleName(name, file, options, ts.sys, resolutionCache).resolvedModule?.resolvedFileName;
        if (graph.has(target)) graph.get(file).add(target);
        else if (!target && !/\.(css|json|svg|png|jpe?g|webp|avif|gif|mp3|m4a|woff2?)$/.test(name)) {
          unresolved.push([display(file), name]);
        }
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
}

const active = new Set();
const visited = new Set();
const stack = [];
const cycles = [];
function findCycles(file) {
  if (active.has(file)) {
    cycles.push([...stack.slice(stack.indexOf(file)), file].map(display));
    return;
  }
  if (visited.has(file)) return;
  visited.add(file);
  active.add(file);
  stack.push(file);
  for (const target of graph.get(file)) findCycles(target);
  stack.pop();
  active.delete(file);
}
for (const file of files) findCycles(file);

const modules = Object.fromEntries(files.map((file) => [display(file), [...graph.get(file)].map(display).sort()]));
const edges = Object.values(modules).reduce((count, targets) => count + targets.length, 0);
if (process.argv.includes("--json")) {
  console.log(JSON.stringify({ modules, edges, cycles, unresolved, nonliteralImports }, null, 2));
} else {
  console.log(`${files.length} modules, ${edges} runtime edges, ${cycles.length} cycles, ${unresolved.length} unresolved imports.`);
  if (nonliteralImports) console.log(`${nonliteralImports} non-literal imports could not be followed.`);
  for (const cycle of cycles) console.error(cycle.join(" → "));
  for (const [file, name] of unresolved) console.error(`${file}: could not resolve ${name}`);
}
if (cycles.length || unresolved.length) process.exitCode = 1;
