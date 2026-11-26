import { describe, expect, test } from "bun:test"
import { gunzipSync } from "node:zlib"
import { tarGz, tarGzBytes } from "../src/archive"

const encoder = new TextEncoder()
const decoder = new TextDecoder()

describe("tarGzBytes", () => {
  test("writes one folder with the version's files", () => {
    const archive = tarGzBytes({
      root: "orbit-kit-v1",
      files: [
        { path: "README.md", bytes: encoder.encode("# Orbit Kit") },
        { path: "src/chunk.ts", bytes: encoder.encode("export const chunk = 1") },
      ],
      time: 1_700_000_000_000,
    })

    const files = read(archive)
    expect(files.map((file) => file.name)).toEqual(["orbit-kit-v1/README.md", "orbit-kit-v1/src/chunk.ts"])
    expect(files.map((file) => file.body)).toEqual(["# Orbit Kit", "export const chunk = 1"])
  })

  test("every header carries a valid checksum", () => {
    const archive = tarGzBytes({ root: "kit-v2", files: [{ path: "a.txt", bytes: encoder.encode("hello") }] })
    expect(read(archive).every((file) => file.checksum)).toBe(true)
  })

  test("pads every file to a block and ends with two empty blocks", () => {
    const archive = tarGzBytes({ root: "kit-v1", files: [{ path: "a.txt", bytes: new Uint8Array(600) }] })
    const data = new Uint8Array(gunzipSync(archive))
    expect(data.length % 512).toBe(0)
    expect(data.subarray(data.length - 1024).every((byte) => byte === 0)).toBe(true)
  })
})

describe("tarGz", () => {
  test("streams the same archive from file streams", async () => {
    const body = "# streamed\n"
    const archive = tarGz({
      root: "kit-v3",
      files: [
        {
          path: "README.md",
          size: encoder.encode(body).byteLength,
          stream: () => new Blob([encoder.encode(body)]).stream(),
        },
      ],
    })
    const bytes = new Uint8Array(await new Response(archive).arrayBuffer())
    const files = read(bytes)
    expect(files.map((file) => file.name)).toEqual(["kit-v3/README.md"])
    expect(files[0].body).toBe(body)
    expect(files[0].checksum).toBe(true)
  })
})

function read(archive: Uint8Array) {
  const data = new Uint8Array(gunzipSync(archive))
  const files: Array<{ name: string; body: string; checksum: boolean }> = []
  let offset = 0
  while (offset + 512 <= data.length) {
    const header = data.subarray(offset, offset + 512)
    if (header.every((byte) => byte === 0)) break
    const name = field(header, 0, 100)
    const prefix = field(header, 345, 500)
    const size = Number.parseInt(field(header, 124, 136), 8)
    const stored = Number.parseInt(field(header, 148, 154), 8)
    const copy = new Uint8Array(header)
    copy.fill(0x20, 148, 156)
    const sum = copy.reduce((total, byte) => total + byte, 0)
    files.push({
      name: prefix ? `${prefix}/${name}` : name,
      body: decoder.decode(data.subarray(offset + 512, offset + 512 + size)),
      checksum: stored === sum,
    })
    offset += 512 + Math.ceil(size / 512) * 512
  }
  return files
}

function field(header: Uint8Array, start: number, end: number): string {
  return decoder.decode(header.subarray(start, end)).replace(/\0.*$/s, "")
}
