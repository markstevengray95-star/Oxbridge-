import test from "node:test"
import assert from "node:assert/strict"
import {readFileSync} from "node:fs"

const read = p => readFileSync(new URL("../"+p, import.meta.url), "utf8")
const manifest = JSON.parse(read("package.json"))
const lock = JSON.parse(read("package-lock.json"))

test("patched React, RSC, Vite and transitive critical dependencies remain pinned", () => {
  const expected = {"cross-spawn":"7.1.0","react":"19.2.9","react-dom":"19.2.9","react-server-dom-webpack":"19.2.9","vite":"8.3.3","undici":"7.30.1","rolldown":"1.2.11"};
  for (const [name, version] of Object.entries(expected)) {
    const p=lock.packages["node_modules/"+name]
    assert.equal(p?.version, version, `${name} reverted to vulnerable release`)
    assert.match(p.integrity, /^sha512-[A-Za-z0-9+/=]+$/)
    if (manifest.dependencies?.[name]) assert.equal(manifest.dependencies[name],version)
    if (manifest.devDependencies?.[name]) assert.equal(manifest.devDependencies[name],version)
  }
  assert.equal(lock.packages[""].dependencies.react, manifest.dependencies.react)
  assert.equal(lock.packages[""].dependencies["react-dom"], manifest.dependencies["react-dom"])
  assert.equal(lock.packages[""].devDependencies.vite, manifest.devDependencies.vite)
  assert.equal(lock.packages[""].devDependencies["react-server-dom-webpack"], manifest.devDependencies["react-server-dom-webpack"])
})

test("all native Rolldown bindings match the Vite-pinned version",()=>{
 const rolldown=lock.packages["node_modules/rolldown"]
 assert.equal(rolldown.version,"1.2.11")
 assert.equal(lock.packages["node_modules/vite"].dependencies.rolldown,"~1.2.11")
 for (const [name,version] of Object.entries(rolldown.optionalDependencies)) {
   assert.equal(version,rolldown.version)
   const binding=lock.packages["node_modules/"+name]
   assert.equal(binding?.version,version, name)
   assert.match(binding.integrity,/^sha512-[A-Za-z0-9+/=]+$/)
 }
})

test("security CI fails on high-severity development and production dependencies",()=>{
 const workflow=read(".github/workflows/security-audit.yml")
 assert.match(workflow,/run: npm audit --audit-level=high/)
 assert.match(workflow,/run: npm audit --omit=dev --audit-level=high/)
 assert.doesNotMatch(workflow,/continue-on-error: true\n        run: npm audit --audit-level=high/)
})
