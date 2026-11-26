import { gzipSync } from "node:zlib"

export type ArchiveEntry = {
  path: string
  size: number
  stream: () => ReadableStream<Uint8Array>
}

const block = 512
const encoder = new TextEncoder()

/**
 * A streamed `.tar.gz` of one project version, so a snapshot can be cloned with plain
 * `curl | tar` without a git server and without holding the version in memory. The archive
 * holds one top-level folder, like a hosted tarball.
 */
export function tarGz(input: { root: string; files: ArchiveEntry[]; time?: number }): ReadableStream<Uint8Array> {
  const time = Math.floor((input.time ?? Date.now()) / 1000)
  // Bun's CompressionStream accepts BufferSource; the stream carries Uint8Array chunks.
  const gzip = new CompressionStream("gzip") as unknown as TransformStream<Uint8Array, Uint8Array>
  return stream(entries(input.root, input.files, time)).pipeThrough(gzip)
}

/** The same bytes, buffered. Used by tests and by callers that want a BodyInit. */
export function tarGzBytes(input: { root: string; files: Array<{ path: string; bytes: Uint8Array }>; time?: number }): Uint8Array<ArrayBuffer> {
  const files = input.files.map((file) => ({ path: file.path, size: file.bytes.byteLength, bytes: file.bytes }))
  const time = Math.floor((input.time ?? Date.now()) / 1000)
  const chunks = files.flatMap((file) => {
    const name = splitPath(`${input.root}/${file.path}`)
    return [header(name, file.size, time), file.bytes, padding(file.size)]
  })
  chunks.push(new Uint8Array(block * 2))
  const compressed = gzipSync(Buffer.concat(chunks), { level: 9 })
  const bytes = new Uint8Array(compressed.byteLength)
  bytes.set(compressed)
  return bytes
}

async function* entries(root: string, files: ArchiveEntry[], time: number): AsyncGenerator<Uint8Array> {
  for (const file of files) {
    yield header(splitPath(`${root}/${file.path}`), file.size, time)
    const reader = file.stream().getReader()
    while (true) {
      const chunk = await reader.read()
      if (chunk.done) break
      yield chunk.value
    }
    const pad = padding(file.size)
    if (pad.byteLength > 0) yield pad
  }
  yield new Uint8Array(block * 2)
}

function stream(chunks: AsyncGenerator<Uint8Array>): ReadableStream<Uint8Array> {
  const iterator = chunks[Symbol.asyncIterator]()
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      const next = await iterator.next()
      if (next.done) return controller.close()
      controller.enqueue(next.value)
    },
  })
}

/** ustar stores long names as a 155-byte folder prefix plus a 100-byte name. */
function splitPath(path: string): { name: string; prefix: string } {
  if (path.length <= 100) return { name: path, prefix: "" }
  const parts = path.split("/")
  for (let index = parts.length - 1; index > 0; index--) {
    const name = parts.slice(index - 1).join("/")
    const prefix = parts.slice(0, index - 1).join("/")
    if (name.length <= 100 && prefix.length <= 155) return { name, prefix }
  }
  throw new Error(`Path is too long for a tar archive: ${path}`)
}

function header(screen: { name: string; prefix: string }, size: number, time: number): Uint8Array {
  const out = new Uint8Array(block)
  const put = (value: string, offset: number) => out.set(encoder.encode(value), offset)
  const octal = (value: number, digits: number) => value.toString(8).padStart(digits, "0")

  put(screen.name, 0)
  put("0000644\0", 100)
  put("0000000\0", 108)
  put("0000000\0", 116)
  put(`${octal(size, 11)}\0`, 124)
  put(`${octal(time, 11)}\0`, 136)
  put("        ", 148)
  put("0", 156)
  put("ustar\0" + "00", 257)
  put("orbt", 265)
  put("orbt", 297)
  put(screen.prefix, 345)

  const checksum = out.reduce((sum, byte) => sum + byte, 0)
  put(`${octal(checksum, 6)}\0 `, 148)
  return out
}

function padding(size: number): Uint8Array {
  const remainder = size % block
  return new Uint8Array(remainder === 0 ? 0 : block - remainder)
}
