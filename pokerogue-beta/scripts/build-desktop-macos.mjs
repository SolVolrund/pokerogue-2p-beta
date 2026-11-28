import { spawn } from "node:child_process";
import { copyFile, cp, mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

export function getMacBuildEnvironment(source = process.env) {
  const env = { ...source };
  // Empty CSC_LINK is a relative certificate path on macOS, not "no certificate".
  for (const key of ["CSC_LINK", "CSC_KEY_PASSWORD", "CSC_INSTALLER_LINK", "CSC_INSTALLER_KEY_PASSWORD"]) {
    delete env[key];
  }
  env.CSC_IDENTITY_AUTO_DISCOVERY = "false";
  return env;
}

export async function prepareMacBuild(rootPath, arch) {
  if (!["arm64", "x64"].includes(arch)) {
    throw new Error("Choose arm64 (Apple Silicon) or x64 (Intel).");
  }

  const packagePath = path.join(rootPath, "package.json");
  const packageJson = JSON.parse(await readFile(packagePath, "utf8"));
  const require = createRequire(packagePath);
  // Use the lockfile-installed version, not the lower bound of a dependency range.
  const electronVersion = require("electron/package.json").version;
  const version = String(packageJson.version).replace(/^(\d+\.\d+\.\d+)\.(\d+(?:\.\d+)*)$/, "$1-$2");
  if (!/^\d+\.\d+\.\d+(?:[-+][\w.-]+)?$/.test(version)) {
    throw new Error(`Invalid desktop version: ${packageJson.version}`);
  }
  await readFile(path.join(rootPath, "dist", "index.html"));

  const stageRoot = path.join(rootPath, "desktop-stage");
  await mkdir(stageRoot, { recursive: true });
  const appDir = await mkdtemp(path.join(stageRoot, `mac-${arch}-`));
  const releaseDir = path.join(rootPath, "desktop-release", path.basename(appDir));
  await mkdir(path.join(appDir, "scripts"), { recursive: true });
  await cp(path.join(rootPath, "dist"), path.join(appDir, "dist"), { recursive: true });
  await copyFile(path.join(rootPath, "desktop", "electron", "main.cjs"), path.join(appDir, "main.cjs"));
  await copyFile(path.join(rootPath, "scripts", "two-player-ws-relay.mjs"), path.join(appDir, "scripts", "two-player-ws-relay.mjs"));
  await copyFile(path.join(rootPath, "assets", "logo512.png"), path.join(appDir, "app-icon.png"));
  await copyFile(path.join(rootPath, "desktop", "electron", "entitlements.mac.plist"), path.join(appDir, "entitlements.mac.plist"));

  const appPackage = {
    name: "pokerogue-2p-desktop",
    version,
    private: true,
    description: "PokeRogue 2P desktop build",
    author: "SolVolrund",
    main: "main.cjs",
    packageManager: "npm@11.9.0",
    dependencies: {},
    devDependencies: {},
  };
  const config = {
    appId: "net.pokerogue.two-player",
    productName: "PokeRogue 2P",
    electronVersion,
    asar: false,
    npmRebuild: false,
    directories: { output: releaseDir },
    files: ["main.cjs", "dist/**/*", "scripts/two-player-ws-relay.mjs", "app-icon.png", "package.json"],
    mac: {
      target: [{ target: "zip", arch: [arch] }, { target: "dmg", arch: [arch] }],
      icon: "app-icon.png",
      category: "public.app-category.games",
      identity: "-",
      hardenedRuntime: true,
      entitlements: "entitlements.mac.plist",
      entitlementsInherit: "entitlements.mac.plist",
      notarize: false,
      artifactName: "PokeRogue2P-${version}-mac-${arch}.${ext}",
    },
    dmg: { sign: false },
  };
  await writeFile(path.join(appDir, "package.json"), `${JSON.stringify(appPackage, null, 2)}\n`);
  await writeFile(path.join(appDir, "electron-builder.mac.json"), `${JSON.stringify(config, null, 2)}\n`);
  return { appDir, releaseDir, config };
}

async function main() {
  if (process.platform !== "darwin") {
    throw new Error("Mac packaging must run on macOS. Use the Build PokeRogue 2P macOS workflow on GitHub.");
  }
  if (process.argv.length > 3) {
    throw new Error("Usage: node scripts/build-desktop-macos.mjs [arm64|x64]");
  }
  const rootPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const { appDir, releaseDir } = await prepareMacBuild(rootPath, process.argv[2] ?? process.arch);
  const child = spawn(process.execPath, [
    path.join(rootPath, "node_modules", "electron-builder", "cli.js"),
    "--mac", "--config", "electron-builder.mac.json", "--publish", "never",
  ], {
    cwd: appDir,
    stdio: "inherit",
    env: getMacBuildEnvironment(),
  });
  const exitCode = await new Promise((resolve, reject) => {
    child.once("error", reject);
    child.once("exit", code => resolve(code ?? 1));
  });
  if (exitCode !== 0) {
    throw new Error(`Mac packaging failed with exit code ${exitCode}.`);
  }
  console.log(`Ad-hoc signed test builds (not notarized): ${releaseDir}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
