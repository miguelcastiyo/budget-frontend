// Lets the Node checks require the app's TypeScript: `@/` resolves to the repo root, and .ts/.tsx
// files are transpiled (types are stripped, not checked: `npm run typecheck` does that).
// Transpiled output is cached on disk by source content, so the ~40 checks that `npm test` runs at
// once don't each transpile the same files again.
const crypto = require("node:crypto")
const fs = require("node:fs")
const Module = require("node:module")
const path = require("node:path")

const root = path.resolve(__dirname, "..")
const cacheDir = path.join(root, "node_modules/.cache/ts-checks")
// CommonJS, ES2020 and react-jsx, as numbers: loading TypeScript to read its enums costs more than
// a cache hit, so it is only loaded to transpile a file the cache doesn't hold.
const compilerOptions = { module: 1, target: 7, esModuleInterop: true, jsx: 4 }
const typescriptVersion = JSON.parse(fs.readFileSync(require.resolve("typescript/package.json"), "utf8")).version
// Part of every cache key, so a TypeScript upgrade or an options change never reuses old output.
const salt = `${typescriptVersion}:${JSON.stringify(compilerOptions)}`
fs.mkdirSync(cacheDir, { recursive: true })

const resolve = Module._resolveFilename
Module._resolveFilename = function (request, parent, isMain, options) {
  return resolve.call(this, request.startsWith("@/") ? path.join(root, request.slice(2)) : request, parent, isMain, options)
}

function compile(module, filename) {
  const source = fs.readFileSync(filename, "utf8")
  const key = crypto.createHash("sha1").update(salt).update(filename).update(source).digest("hex")
  const cached = path.join(cacheDir, `${key}.js`)
  let output
  try {
    output = fs.readFileSync(cached, "utf8")
  } catch {
    output = require("typescript").transpileModule(source, { compilerOptions, fileName: filename }).outputText
    // Written under a unique name then renamed, so a check running alongside never reads half a file.
    const temporary = `${cached}.${process.pid}.tmp`
    fs.writeFileSync(temporary, output)
    fs.renameSync(temporary, cached)
  }
  module._compile(output, filename)
}
require.extensions[".ts"] = compile
require.extensions[".tsx"] = compile

module.exports = { root }
