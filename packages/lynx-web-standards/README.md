# `@aloka-lynx/web-standards`

PrimJS 4.3 Web Standards runtime polyfills and streaming helpers for **Aloka Lynx SDK (`peerNativeSdk: ">=1.2.0 <2.0.0"`)**.

Fills the standard Web API gaps in Lynx's PrimJS engine:
- `crypto` (`getRandomValues`, `randomUUID`) backed by native `AngularLynxCrypto`
- `LynxWebSocket` backed by native `AngularLynxWebSocket` (works in Release builds)
- Streaming `LynxTextEncoder` / `LynxTextDecoder` (UTF-8 multi-byte chunk safe)
- `LynxReadableStream`, `streamFetch()`, and `LynxEventSource` (SSE AI chat streaming)
- `parseHttpUrl()` — PrimJS-safe URL parser (since PrimJS does not ship browser `new URL()`)

## Installation

```bash
pnpm add @aloka-lynx/web-standards
# or
npm install @aloka-lynx/web-standards
```

## Quick Usage

### Install Polyfills at Entry Startup

```ts
import { installWebStandards, parseHttpUrl } from '@aloka-lynx/web-standards'

installWebStandards()

// PrimJS-safe URL parsing (never use browser `new URL(...)` directly)
const parsed = parseHttpUrl('https://api.example.com/v1/chat?stream=1')
```

### SSE AI Streaming with Native `<markdown>`

```ts
import { LynxEventSource, streamFetch, LynxTextDecoder } from '@aloka-lynx/web-standards'

const es = new LynxEventSource('https://api.example.com/v1/sse')
es.onmessage = (event) => {
  console.log('chunk:', event.data)
}

// Or chunked fetch streaming
const res = await streamFetch('https://api.example.com/v1/stream', { method: 'POST' })
const reader = res.body.getReader()
const decoder = new LynxTextDecoder('utf-8')
while (true) {
  const { done, value } = await reader.read()
  if (done) break
  const text = decoder.decode(value, { stream: true })
  console.log(text)
}
```

## Subpath Exports

- `@aloka-lynx/web-standards`
- `@aloka-lynx/web-standards/crypto`
- `@aloka-lynx/web-standards/websocket`
- `@aloka-lynx/web-standards/text-codec`
- `@aloka-lynx/web-standards/readable-stream`
- `@aloka-lynx/web-standards/stream-fetch`
- `@aloka-lynx/web-standards/event-source`

## Documentation & Source

- Repository: https://github.com/fulisadawang/lynx-navigation-to-ota
- Quickstart Guide: https://github.com/fulisadawang/lynx-navigation-to-ota/blob/main/docs/ALOKA_LYNX_QUICKSTART.md
