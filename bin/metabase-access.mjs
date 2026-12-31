// Loaded only in the official Node mb child. Its HTTP transport uses global
// fetch and has no custom header option. Keep Access out of PIMA's transport.
const token = process.env.PIMA_MB_ACCESS_TOKEN
delete process.env.PIMA_MB_ACCESS_TOKEN

const send = globalThis.fetch
globalThis.fetch = async (input, init) => {
  const url = new URL(input instanceof Request ? input.url : input)
  if (url.origin !== 'https://metabase.pima.io') throw new Error('Unexpected Metabase destination.')
  const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined))
  if (token) headers.set('CF-Access-Token', token)
  // A redirect to the login screen must never receive the key or the token.
  const response = await send(input, {...init, headers, redirect: 'manual'})
  if ((response.status >= 300 && response.status < 400) ||
      response.headers.get('content-type')?.startsWith('text/html')) {
    await response.body?.cancel()
    return new Response('Renew Cloudflare Access for Metabase.', {status: 403})
  }
  return response
}
