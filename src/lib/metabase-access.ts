import {execFile, spawn} from 'node:child_process'
import {promisify} from 'node:util'

const execute = promisify(execFile)
export const metabaseOrigin = 'https://metabase.pima.io'
export class MetabaseAccessError extends Error {}
const renew = 'Run `cloudflared access login https://metabase.pima.io >/dev/null` in your terminal and retry.'

// The unauthenticated current-user endpoint returns 401 once the request
// reaches Metabase. Check this before issuing a new, one-time personal key.
export async function metabaseAccessSession(): Promise<string | undefined> {
  const probe = async (token?: string) => {
    const response = await fetch(metabaseOrigin + '/api/user/current', {
      headers: token ? {'CF-Access-Token': token} : {},
      redirect: 'manual',
      signal: AbortSignal.timeout(10000),
    })
    await response.body?.cancel()
    return response
  }
  const initial = await probe()
  if (initial.status === 401 && !initial.headers.has('www-authenticate')) return undefined
  if (![301, 302, 303, 307, 308, 401, 403].includes(initial.status)) {
    throw new Error('Unexpected Metabase sign-in response (' + initial.status + ').')
  }

  let token: string
  try {
    const {stdout} = await execute('cloudflared', ['access', 'token', '-app=' + metabaseOrigin], {
      timeout: 15000, maxBuffer: 32768, env: mbEnvironment(undefined, false),
    })
    token = stdout.trim()
  } catch {
    throw new MetabaseAccessError('A valid Cloudflare Access session is required. ' + renew)
  }
  if (!/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token)) throw new MetabaseAccessError(renew)
  const response = await probe(token)
  if (response.status !== 401 || response.headers.has('www-authenticate')) {
    throw new MetabaseAccessError('Could not confirm Metabase access. ' + renew)
  }
  return token
}

export function mbEnvironment(token?: string, production = true): NodeJS.ProcessEnv {
  const env = {...process.env}
  // Ambient keys take precedence over piped stdin or a named profile in mb.
  for (const name of [
    'PIMA_TOKEN', 'PIMA_MB_ACCESS_TOKEN', 'MB_API_KEY', 'METABASE_API_KEY', 'MB_URL', 'METABASE_URL',
    'METABASE_ADMIN_API_KEY', 'METABASE_CF_ACCESS_TOKEN', 'METABASE_CF_ACCESS_CLIENT_ID', 'METABASE_CF_ACCESS_CLIENT_SECRET',
  ]) {
    delete env[name]
  }
  if (production) {
    const hook = new URL('../../bin/metabase-access.mjs', import.meta.url)
    env.NODE_OPTIONS = [env.NODE_OPTIONS, '--import=' + hook.href].filter(Boolean).join(' ')
    if (token) env.PIMA_MB_ACCESS_TOKEN = token
  }
  return env
}

export async function runMetabase(args: string[]): Promise<number> {
  const env = mbEnvironment(await metabaseAccessSession())
  return new Promise((resolve, reject) => {
    const child = spawn('mb', args, {env, stdio: 'inherit'})
    child.on('error', () => reject(new Error('Could not start the official Metabase CLI (mb).')))
    child.on('close', code => resolve(code ?? 1))
  })
}

// Only expose this operation when a user binds a local profile at MCP startup.
// No model-selected profile, URL, command, file path, key, or SQL.
export async function queryMetabaseCard(profile: string, cardId: number, limit: number): Promise<unknown> {
  const env = mbEnvironment(await metabaseAccessSession())
  try {
    const {stdout} = await execute('mb', [
      'card', 'query', String(cardId), '--profile', profile, '--limit', String(limit), '--json',
    ], {env, timeout: 60000, maxBuffer: 1024 * 1024})
    // mb can exit successfully with a failed query in its JSON payload.
    const result = JSON.parse(stdout)
    const rows = result?.data?.rows
    if (result?.status !== 'completed' || !Array.isArray(rows) || !rows.every(Array.isArray)) {
      throw new Error('Invalid question result')
    }
    return {
      status: 'completed',
      row_count: result.row_count ?? rows.length,
      data: {cols: result.data.cols, rows: rows.slice(0, limit)},
    }
  } catch {
    throw new Error('Metabase question failed. Check the profile, Access session, and question permissions in your terminal.')
  }
}
