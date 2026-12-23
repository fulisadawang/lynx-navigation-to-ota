#!/usr/bin/env node
import { SERVER_INFO, startStdioMcpServer } from '../src/server.mjs'

const argv = process.argv.slice(2)

if (argv.includes('--version') || argv.includes('-v')) {
  process.stdout.write(`${SERVER_INFO.version}\n`)
  process.exit(0)
}

if (argv.includes('--help') || argv.includes('-h')) {
  process.stdout.write(
    [
      `${SERVER_INFO.name} v${SERVER_INFO.version}`,
      'Official zero-dependency Stdio Model Context Protocol (MCP) Server for Aloka Lynx SDK v1.2.0.',
      '',
      'Usage:',
      '  npx -y @aloka/lynx-mcp          Start stdio JSON-RPC 2.0 MCP server (NDJSON & Content-Length compatible)',
      '  aloka-lynx-mcp --version        Print server version',
      '  aloka-lynx-mcp --help           Show this help message',
      '',
    ].join('\n'),
  )
  process.exit(0)
}

startStdioMcpServer()
