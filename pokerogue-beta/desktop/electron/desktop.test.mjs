import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { getMacBuildEnvironment, prepareMacBuild } from "../../scripts/build-desktop-macos.mjs";

const require = createRequire(import.meta.url);
const rootPath = fileURLToPath(new URL("../../", import.meta.url));
const electronBuilderRequire = createRequire(require.resolve("electron-builder"));
const builderRequire = createRequire(electronBuilderRequire.resolve("app-builder-lib"));

test("Electron Builder reproduces the directory error for an empty certificate path", async () => {
  const { importCertificate } = electronBuilderRequire("app-builder-lib/out/codeSign/codesign.js");
  await assert.rejects(importCertificate("", undefined, rootPath), {
    message: `${path.resolve(rootPath)} not a file`,
  });
});

test("Ad-hoc Mac builds omit certificate credentials instead of passing empty paths", () => {
  for (const link of ["", "inherited-certificate.p12"]) {
    const source = {
      PATH: "keep-path",
      CSC_LINK: link,
      CSC_KEY_PASSWORD: "test-password",
      CSC_INSTALLER_LINK: "installer.p12",
      CSC_INSTALLER_KEY_PASSWORD: "test-installer-password",
      CSC_IDENTITY_AUTO_DISCOVERY: "true",
    };
    const original = { ...source };
    const env = getMacBuildEnvironment(source);
    assert.deepEqual(env, { PATH: "keep-path", CSC_IDENTITY_AUTO_DISCOVERY: "false" });
    assert.deepEqual(source, original);
  }
  assert.deepEqual(getMacBuildEnvironment({}), { CSC_IDENTITY_AUTO_DISCOVERY: "false" });
});

for (const arch of ["arm64", "x64"]) {
  test(`Mac ${arch} staging preserves source and includes the game and relay`, async t => {
    const root = await mkdtemp(path.join(os.tmpdir(), "pokerogue-mac-test-"));
    t.after(() => rm(root, { recursive: true, force: true }));
    const sourcePackage = JSON.stringify({ version: "1.12.0.1", devDependencies: { electron: "^42.0.0" } });
    const files = {
      "package.json": sourcePackage,
      "node_modules/electron/package.json": JSON.stringify({ version: "42.5.0" }),
      "dist/index.html": "game",
      "dist/assets/test.json": "{}",
      "desktop/electron/main.cjs": "launcher",
      "desktop/electron/entitlements.mac.plist": "entitlements",
      "scripts/two-player-ws-relay.mjs": "relay",
      "assets/logo512.png": "icon",
      "desktop-stage/windows-sentinel": "keep",
      "desktop-release/PokeRogue2P.exe": "keep",
    };
    for (const [name, content] of Object.entries(files)) {
      const target = path.join(root, name);
      await mkdir(path.dirname(target), { recursive: true });
      await writeFile(target, content);
    }
    const { appDir, releaseDir, config } = await prepareMacBuild(root, arch);
    assert.equal(await readFile(path.join(root, "package.json"), "utf8"), sourcePackage);
    assert.equal(await readFile(path.join(root, "desktop-stage/windows-sentinel"), "utf8"), "keep");
    assert.equal(await readFile(path.join(root, "desktop-release/PokeRogue2P.exe"), "utf8"), "keep");
    for (const [name, expected] of Object.entries({
      "dist/index.html": "game",
      "dist/assets/test.json": "{}",
      "scripts/two-player-ws-relay.mjs": "relay",
      "main.cjs": "launcher",
      "app-icon.png": "icon",
      "entitlements.mac.plist": "entitlements",
    })) {
      assert.equal(await readFile(path.join(appDir, name), "utf8"), expected);
    }
    const stagedPackage = JSON.parse(await readFile(path.join(appDir, "package.json"), "utf8"));
    assert.equal(stagedPackage.version, "1.12.0-1");
    assert.equal(stagedPackage.packageManager, "npm@11.9.0");
    const { detectPackageManager } = electronBuilderRequire("app-builder-lib/out/node-module-collector/packageManager.js");
    const manager = await detectPackageManager([appDir, root]);
    assert.equal(manager.pm, "npm");
    assert.equal(manager.resolvedDirectory, appDir);
    assert.equal(config.electronVersion, "42.5.0");
    assert.equal(config.directories.output, releaseDir);
    assert.deepEqual(config.mac.target, [{ target: "zip", arch: [arch] }, { target: "dmg", arch: [arch] }]);
    assert.equal(config.mac.identity, "-");
    assert.equal(config.mac.notarize, false);
    assert.equal(config.mac.entitlementsInherit, "entitlements.mac.plist");
    assert.deepEqual(JSON.parse(await readFile(path.join(appDir, "electron-builder.mac.json"), "utf8")), config);

    const { validateConfiguration } = electronBuilderRequire("app-builder-lib/out/util/config/config.js");
    await validateConfiguration(config, { isEnabled: false });
  });
}

test("Mac packaging rejects unsupported architectures before writing files", async () => {
  await assert.rejects(prepareMacBuild(rootPath, "ia32"), /Choose arm64/);
});

test("Mac CI is discoverable at the repository root and supplies app environment settings", async () => {
  const yaml = builderRequire("js-yaml");
  const workflow = yaml.load(await readFile(path.join(rootPath, "../.github/workflows/build-desktop-macos.yml"), "utf8"));
  assert.ok(Object.hasOwn(workflow.on, "workflow_dispatch"));
  assert.equal(workflow.permissions.contents, "read");
  const job = workflow.jobs.build;
  assert.equal(job.defaults.run["working-directory"], "pokerogue-beta");
  assert.deepEqual(job.strategy.matrix.include.map(entry => entry.arch), ["arm64", "x64"]);
  const buildStep = job.steps.find(step => step.run === "pnpm build:app");
  assert.equal(buildStep.env.VITE_BYPASS_LOGIN, "1");
  assert.equal(buildStep.env.VITE_ONLINE_SERVICE_URL, "https://lobbies.scooom.cc");
  assert.equal(job.steps.find(step => step.uses?.startsWith("actions/checkout")).with.submodules, "recursive");
});

test("Mac CI passes the quoted executable before lipo's architecture list and uses Mach-O names", async () => {
  const yaml = builderRequire("js-yaml");
  const workflow = yaml.load(await readFile(path.join(rootPath, "../.github/workflows/build-desktop-macos.yml"), "utf8"));
  const job = workflow.jobs.build;
  assert.deepEqual(job.strategy.matrix.include.map(({ arch, macho_arch }) => [arch, macho_arch]), [
    ["arm64", "arm64"],
    ["x64", "x86_64"],
  ]);
  const verification = job.steps.find(step => step.name === "Verify application signature and architecture");
  const lipoCommand = verification.run.split("\n").find(line => line.trim().startsWith("lipo "));
  assert.equal(lipoCommand.trim(), 'lipo "$app/Contents/MacOS/PokeRogue 2P" -verify_arch "${{ matrix.macho_arch }}"');
});

test("Mac test entitlements support Electron JIT and ad-hoc library loading", async () => {
  const plist = builderRequire("plist");
  const entitlements = plist.parse(await readFile(path.join(rootPath, "desktop/electron/entitlements.mac.plist"), "utf8"));
  assert.equal(entitlements["com.apple.security.cs.allow-jit"], true);
  assert.equal(entitlements["com.apple.security.cs.disable-library-validation"], true);
});

for (const format of ["cjs", "esm"]) {
  test(`Mac signer ${format} limits file operations across nested asset directories`, async () => {
    const signerEntry = builderRequire.resolve("@electron/osx-sign");
    const signerRequire = createRequire(signerEntry);
    const utilPath = path.resolve(path.dirname(signerEntry), "..", format, "util.js");
    let source = await readFile(utilPath, "utf8");
    if (format === "esm") {
      const ts = require("typescript");
      source = ts.transpileModule(source, {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
      }).outputText;
    }

    const appPath = path.resolve("virtual-signing-test.app");
    const dirs = new Map([[appPath, []]]);
    const files = new Set();
    const binaries = new Set();
    const expected = new Set();
    const removed = [];
    function addDir(parent, name) {
      const dir = path.join(parent, name);
      dirs.get(parent).push(name);
      dirs.set(dir, []);
      return dir;
    }
    function addFile(parent, name, binary = false) {
      const file = path.join(parent, name);
      dirs.get(parent).push(name);
      files.add(file);
      if (binary) { binaries.add(file); expected.add(file); }
      return file;
    }
    for (let i = 0; i < 8; i++) {
      const parent = addDir(appPath, `sprites-${i}`);
      for (let j = 0; j < 4; j++) {
        const dir = addDir(parent, `forms-${j}`);
        for (let k = 0; k < 64; k++) {
          addFile(dir, `${k}.${k % 2 ? "json" : "png"}`, k % 2 === 0);
        }
      }
    }
    const framework = addDir(appPath, "Electron.framework");
    expected.add(framework);
    addFile(framework, "Electron", true);
    const helper = addDir(appPath, "Helper.app");
    expected.add(helper);
    addFile(helper, "Helper", true);
    const temporary = addFile(helper, "old.cstemp");
    let active = 0;
    let peak = 0;
    let scanned = 0;
    async function io(operation) {
      active++;
      peak = Math.max(peak, active);
      try {
        await new Promise(resolve => setImmediate(resolve));
        if (active > 32) throw Object.assign(new Error("too many open files"), { code: "EMFILE" });
        return operation();
      } finally {
        active--;
      }
    }
    const fakeFs = {
      readdir: dir => io(() => dirs.get(dir)),
      stat: file => io(() => ({
        isFile: () => files.has(file),
        isDirectory: () => dirs.has(file),
        isSymbolicLink: () => false,
      })),
      remove: file => io(() => removed.push(file)),
    };
    const module = { exports: {} };
    vm.runInNewContext(source, {
      exports: module.exports,
      module,
      require: name => {
        if (name === "fs-extra") return fakeFs;
        if (name === "isbinaryfile") return { isBinaryFile: file => io(() => { scanned++; return binaries.has(file); }) };
        return signerRequire(name);
      },
      process,
      console,
      Buffer,
    }, { filename: utilPath });
    const result = await module.exports.walkAsync(appPath);
    assert.deepEqual([...result].sort(), [...expected].sort());
    assert.deepEqual(removed, [temporary]);
    assert.equal(scanned, 2050);
    assert.equal(active, 0);
    assert.ok(peak <= 8, `Peak concurrent file operations: ${peak}`);
  });
}

async function mockLauncher(platform) {
  const app = new EventEmitter();
  app.getAppPath = () => rootPath;
  app.whenReady = () => Promise.resolve();
  let quits = 0;
  let closes = 0;
  app.quit = () => { quits++; app.emit("before-quit"); };
  const windows = [];
  const server = new EventEmitter();
  let address;
  server.listen = (port, host, ready) => { address = { port }; ready(); };
  server.address = () => address;
  server.close = () => { closes++; address = null; };
  class BrowserWindow {
    static getAllWindows() { return windows; }
    constructor() {
      windows.push(this);
      this.webContents = { setWindowOpenHandler() {}, openDevTools() {} };
    }
    async loadURL(url) { this.url = url; }
  }
  const source = await readFile(path.join(rootPath, "desktop/electron/main.cjs"), "utf8");
  vm.runInNewContext(source, {
    require: name => {
      if (name === "electron") return { app, BrowserWindow, shell: {} };
      if (name === "node:http") return { createServer: () => server };
      if (name === "node:fs") return { existsSync: () => false };
      return require(name);
    },
    process: { platform, env: {} },
    console: { warn() {} },
    URL,
  });
  await new Promise(resolve => setImmediate(resolve));
  return { app, windows, get quits() { return quits; }, get closes() { return closes; } };
}

test("Mac Dock activation reopens the game after the last window closes", async () => {
  const launcher = await mockLauncher("darwin");
  assert.equal(launcher.windows.length, 1);
  const originalUrl = launcher.windows[0].url;
  launcher.windows.length = 0;
  launcher.app.emit("window-all-closed");
  assert.equal(launcher.quits, 0);
  assert.equal(launcher.closes, 0);
  launcher.app.emit("activate");
  assert.equal(launcher.windows.length, 1);
  assert.equal(launcher.windows[0].url, originalUrl);
  launcher.app.emit("activate");
  assert.equal(launcher.windows.length, 1);
  launcher.app.quit();
  assert.equal(launcher.closes, 1);
});

test("Windows still quits and closes its game server after its last window closes", async () => {
  const launcher = await mockLauncher("win32");
  launcher.windows.length = 0;
  launcher.app.emit("window-all-closed");
  assert.equal(launcher.quits, 1);
  assert.equal(launcher.closes, 1);
});
