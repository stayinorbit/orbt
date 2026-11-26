import { NodeServices } from "@effect/platform-node"
import { Global } from "@opencode/util/global"
import { AppProcess, type RunResult } from "@opencode/util/process"
import { expect } from "bun:test"
import { Effect, FileSystem, Stream } from "effect"
import { ChildProcessSpawner } from "effect/process/ChildProcessSpawner"
import path from "node:path"
import { Updater } from "../src/services/updater"
import { testEffect } from "../../core/test/lib/effect"

const it = testEffect(NodeServices.layer)

// Orbt disables every update path; only install detection for uninstall remains.
const disabledMessage = "Updates are disabled in this build of Orbt."

const emptyResult = {
  command: "",
  exitCode: 0,
  stdout: Buffer.alloc(0),
  stderr: Buffer.alloc(0),
  stdoutTruncated: false,
  stderrTruncated: false,
} satisfies RunResult

/** AppProcess.layer is internal, so tests assemble the same service from a spawner. */
const appProcessService = (
  spawner: ChildProcessSpawner["Service"],
  respond?: (command: string) => Partial<RunResult>,
) =>
  AppProcess.Service.of({
    ...spawner,
    run: (command) => {
      if (command._tag !== "StandardCommand") return Effect.die("Unexpected piped command")
      return Effect.succeed({
        ...emptyResult,
        command: command.command,
        ...respond?.(command.command),
      })
    },
    runStream: () => Stream.die("Unexpected streaming command"),
  })

const fixture = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem
  const spawner = yield* ChildProcessSpawner
  const root = yield* fs.makeTempDirectoryScoped({ prefix: "orbt-updater-" })
  const global = Global.make({
    home: path.join(root, "home"),
    data: path.join(root, "data"),
    cache: path.join(root, "cache"),
    config: path.join(root, "config"),
    state: path.join(root, "state"),
    tmp: path.join(root, "tmp"),
    bin: path.join(root, "bin"),
    log: path.join(root, "log"),
    repos: path.join(root, "repos"),
  })
  const updater = yield* Updater.Service.pipe(
    Effect.provide(Updater.layer),
    Effect.provideService(Global.Service, global),
    Effect.provideService(AppProcess.Service, appProcessService(spawner)),
  )
  return { updater }
})

it.effect("update paths fail with the disabled message", () =>
  Effect.gen(function* () {
    const { updater } = yield* fixture
    expect(yield* updater.check()).toEqual({ type: "unavailable", message: disabledMessage })
    expect(yield* updater.latest("npm").pipe(Effect.flip)).toEqual(new Error(disabledMessage))
    expect(yield* updater.apply("2.3.4").pipe(Effect.flip)).toEqual(new Error(disabledMessage))
    expect(yield* updater.upgrade("npm", "2.3.4").pipe(Effect.flip)).toEqual(new Error(disabledMessage))
    expect(yield* updater.run()).toBeUndefined()
  }))

it.effect("uninstall keeps detecting the npm global layout", () =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem
    const spawner = yield* ChildProcessSpawner
    const root = yield* fs.makeTempDirectoryScoped({ prefix: "orbt-updater-" })
    const modules = path.join(root, "lib", "node_modules")
    const executable = path.join(modules, "@opencode", "cli", "bin", "opencode")
    yield* fs.makeDirectory(path.dirname(executable), { recursive: true })
    yield* fs.writeFileString(executable, "binary")
    yield* fs.writeFileString(
      path.join(modules, "@opencode", "cli", "package.json"),
      JSON.stringify({ name: "@opencode/cli", version: "2.2.7", bin: { opencode: "bin/opencode" } }),
    )
    const global = Global.make({
      home: path.join(root, "home"),
      data: path.join(root, "data"),
      cache: path.join(root, "cache"),
      config: path.join(root, "config"),
      state: path.join(root, "state"),
      tmp: path.join(root, "tmp"),
      bin: path.join(root, "bin"),
      log: path.join(root, "log"),
      repos: path.join(root, "repos"),
    })
    const updater = yield* Updater.Service.pipe(
      Effect.provide(Updater.layer),
      Effect.provideService(
        FileSystem.FileSystem,
        // The updater resolves the running binary; tests run inside bun, so point it at the fixture install.
        {
          ...fs,
          realPath: (input: string) => (input === process.execPath ? fs.realPath(executable) : fs.realPath(input)),
        },
      ),
      Effect.provideService(Global.Service, global),
      Effect.provideService(
        AppProcess.Service,
        // Only npm reports the package; the other manager checks answer empty.
        appProcessService(spawner, (command) =>
          command === "npm" ? { stdout: Buffer.from(`@opencode/cli@2.2.7 lib/node_modules/@opencode/cli\n`) } : {},
        ),
      ),
    )
    const prefix = yield* fs.realPath(root)
    const prefixArgs = process.platform === "win32" ? [] : ["--prefix", prefix]

    expect(yield* updater.method()).toBe("npm")
    const removal = updater.removal("npm")
    expect(removal?.command).toEqual(["npm", "uninstall", "--global", ...prefixArgs, "@opencode/cli"])
    expect(updater.removal("curl")).toBeUndefined()
  }))
