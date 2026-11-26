import { expect, test } from "bun:test"
import { renderMarkdown } from "../src/views"

test("renders headings and paragraphs", () => {
  expect(renderMarkdown("# Title")).toBe("<h1>Title</h1>")
  expect(renderMarkdown("one\ntwo\n\nthree")).toBe("<p>one two</p>\n<p>three</p>")
})

test("renders lists and inline formatting", () => {
  expect(renderMarkdown("- one\n- two")).toBe("<ul><li>one</li><li>two</li></ul>")
  expect(renderMarkdown("**bold** and `code`")).toBe("<p><strong>bold</strong> and <code>code</code></p>")
})

test("renders fenced code without touching markup", () => {
  const html = renderMarkdown("```\n<script>alert(1)</script>\n```")
  expect(html).toBe("<pre><code>&lt;script&gt;alert(1)&lt;/script&gt;</code></pre>")
})

test("escapes raw html in text", () => {
  const html = renderMarkdown("<img src=x onerror=alert(1)>")
  expect(html).not.toContain("<img")
  expect(html).toContain("&lt;img")
})

test("only links http, https, relative and anchor targets", () => {
  expect(renderMarkdown("[site](https://example.com)")).toContain('href="https://example.com"')
  expect(renderMarkdown("[docs](/docs)")).toContain('href="/docs"')
  expect(renderMarkdown("[bad](javascript:alert(1))")).not.toContain("href=")
})
