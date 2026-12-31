import {afterEach, beforeEach, describe, it} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp, rm, writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {InMemoryTransport} from '@modelcontextprotocol/sdk/inMemory.js'
import {buildServer} from '../src/mcp/server.js'
import {mbEnvironment, metabaseAccessSession, metabaseOrigin} from '../src/lib/metabase-access.js'
import {loginMetabaseCli} from '../src/lib/metabase.js'

const run = promisify(execFile)
const originalFetch = globalThis.fetch
const originalEnv = process.env
const token = 'test.access.token'
let directory: string

describe('Metabase Access', () => {
  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), 'pima-metabase-'))
    process.env = {...originalEnv, PATH: directory + ':' + originalEnv.PATH, PIMA_TOKEN: 'pima-only', MB_API_KEY: 'unrelated'}
    await writeFile(join(directory, 'cloudflared'), `#!/bin/sh
[ "$1 $2 $3" = "access token -app=https://metabase.pima.io" ] || exit 1
[ -z "$PIMA_TOKEN$MB_API_KEY" ] || exit 2
echo test.access.token
`, {mode: 0o700})
  })

  afterEach(async () => {
    process.env = originalEnv
    globalThis.fetch = originalFetch
    await rm(directory, {recursive: true, force: true})
  })

  it('distinguishes the Metabase 401 from an Access redirect and verifies the user session', async () => {
    let calls = 0
    globalThis.fetch = async (url, init) => {
      assert.equal(url, metabaseOrigin + '/api/user/current')
      assert.equal(init?.redirect, 'manual')
      const headers = new Headers(init?.headers)
      assert.equal(headers.has('authorization'), false)
      assert.equal(headers.has('x-api-key'), false)
      assert.equal(headers.get('cf-access-token'), calls === 2 ? token : null)
      return new Response(null, {status: ++calls === 2 ? 302 : 401})
    }
    assert.equal(await metabaseAccessSession(), undefined)
    assert.equal(await metabaseAccessSession(), token)
    assert.equal(calls, 3)
  })

  it('fails closed on an expired session and never propagates token output or stderr', async () => {
    globalThis.fetch = async () => new Response('private login page', {status: 403})
    await assert.rejects(metabaseAccessSession, /cloudflared access login/)
    await writeFile(join(directory, 'cloudflared'), '#!/bin/sh\necho private >&2\nexit 1\n')
    await assert.rejects(metabaseAccessSession, error => {
      assert.match(String(error), /cloudflared access login/)
      assert.doesNotMatch(String(error), /private|test\.access\.token/)
      return true
    })
    await assert.rejects(loginMetabaseCli({url: 'https://other.test', profile: 'p', api_key: 'a'}, {accessToken: token}), /origin/)
  })

  it('adds only the Access header alongside mb auth and never follows a redirect or sends to another host', async () => {
    const mock = join(directory, 'stub.cjs')
    await writeFile(mock, `
      const assert = require('node:assert/strict')
      globalThis.fetch = async (input, options) => {
        const req = new Request(input, options)
        assert.equal(req.url, 'https://metabase.pima.io/api/card')
        assert.equal(options.redirect, 'manual')
        assert.equal(req.headers.get('cf-access-token'), 'test.access.token')
        assert.equal(req.headers.get('x-api-key'), 'mb-key')
        assert.equal(req.headers.get('authorization'), null)
        assert.equal(await req.text(), 'payload')
        return new Response('private', {status: 302, headers: {location: 'https://login.example.com'}})
      }
    `)
    process.env.NODE_OPTIONS = '--require=' + JSON.stringify(mock)
    const env = mbEnvironment(token)
    await run(process.execPath, ['--input-type=module', '-e', `
      import assert from 'node:assert/strict'
      assert.equal(process.env.PIMA_MB_ACCESS_TOKEN, undefined)
      assert.equal(process.env.PIMA_TOKEN, undefined)
      assert.equal(process.env.MB_API_KEY, undefined)
      const result = await fetch('https://metabase.pima.io/api/card', {method: 'POST', headers: {'X-API-Key': 'mb-key'}, body: 'payload'})
      assert.equal(result.status, 403)
      assert.doesNotMatch(await result.text(), /private/)
      await assert.rejects(fetch('https://other.test/api/card'), /destination/)
      await assert.rejects(fetch('http://metabase.pima.io/api/card'), /destination/)
    `], {env})
  })

  it('requires explicit MCP opt-in, current PIMA enrollment and a bounded saved question', async () => {
    const connect = async (profile?: string) => {
      const server = buildServer({host: 'https://pima.io', metabaseProfile: profile})
      const client = new Client({name: 'test', version: '1'})
      const [left, right] = InMemoryTransport.createLinkedPair()
      await Promise.all([server.connect(left), client.connect(right)])
      return client
    }
    const ordinary = await connect()
    const names = (await ordinary.listTools()).tools.map(t => t.name)
    assert.ok(names.includes('pima_metabase_connection'))
    assert.ok(!names.includes('pima_metabase_question'))
    await ordinary.close()
    const client = await connect('my-profile')
    let provisioned = false
    globalThis.fetch = async (url, init) => {
      if (url === 'https://pima.io/api_metabase_connections.json') {
        assert.equal(new Headers(init?.headers).get('authorization'), 'Bearer pima-only')
        return Response.json({provisioned, url: metabaseOrigin, profile: 'my-profile', api_key: 'private'})
      }
      assert.equal(url, metabaseOrigin + '/api/user/current')
      assert.equal(new Headers(init?.headers).get('authorization'), null)
      return new Response(null, {status: 401})
    }
    await writeFile(join(directory, 'mb'), `#!/bin/sh
[ "$*" = "card query 42 --profile my-profile --limit 20 --json" ] || exit 1
[ -z "$PIMA_TOKEN$MB_API_KEY" ] || exit 2
echo "$FAKE_MB_RESULT"
`, {mode: 0o700})
    const call = (id: number, limit?: number) => client.callTool({name: 'pima_metabase_question', arguments: {id, limit}})
    assert.equal((await call(42)).isError, true)
    provisioned = true
    assert.doesNotMatch(JSON.stringify(await client.callTool({name: 'pima_metabase_connection', arguments: {}})), /private/)
    assert.equal((await call(42, 101)).isError, true)
    process.env.FAKE_MB_RESULT = JSON.stringify({
      status: 'completed', row_count: 21,
      data: {cols: [{name: 'result'}], rows: [...Array(20).fill(['success']), ['outside-limit']]},
    })
    const completed = await call(42)
    assert.ok(!completed.isError)
    assert.match(JSON.stringify(completed), /success/)
    assert.doesNotMatch(JSON.stringify(completed), /outside-limit/)
    for (const result of [{status: 'failed', error: 'internal failure'}, {status: 'completed', data: {rows: null}}]) {
      process.env.FAKE_MB_RESULT = JSON.stringify(result)
      const failed = await call(42)
      assert.equal(failed.isError, true)
      assert.doesNotMatch(JSON.stringify(failed), /internal failure/)
    }
    await client.close()
  })
})
