import { defineConfig, type Plugin } from 'vite'

// Optional: lets the Agent page ask Claude to write the briefing. The key stays on this server and is never sent to
// the browser. Only aggregate findings are forwarded, never person-level data. ANTHROPIC_BASE_URL lets you point it at a mock.
const system = `You write a one-page weekly briefing for a clinic manager from JSON findings.
Use only numbers that appear in the findings. Never invent, estimate or round to a new figure.
Say plainly that results are observational and that counts reflect people who attended and were tested.
Structure: a short summary paragraph, a "Data trust" line, then "Suggested actions" as a numbered list taken from the supplied actions.
Plain English, under 200 words, no medical advice.`

function briefProxy(): Plugin {
  return {
    name: 'brief-proxy',
    configureServer(server) {
      server.middlewares.use('/api/brief', async (req, res) => {
        const send = (status: number, body: unknown) => { res.statusCode = status; res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(body)) }
        if (req.method !== 'POST') return send(405, { error: 'Use POST' })
        const key = process.env.ANTHROPIC_API_KEY
        if (!key) return send(503, { error: 'ANTHROPIC_API_KEY is not set on the server' })
        try {
          let raw = ''
          for await (const chunk of req) { raw += chunk; if (raw.length > 200_000) return send(413, { error: 'Request too large' }) }
          const { facts, actions } = JSON.parse(raw)
          const upstream = await fetch((process.env.ANTHROPIC_BASE_URL ?? 'https://api.anthropic.com') + '/v1/messages', {
            method: 'POST',
            headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' },
            body: JSON.stringify({ model: process.env.BRIEF_MODEL ?? 'claude-haiku-5-5', max_tokens: 700, system, messages: [{ role: 'user', content: JSON.stringify({ facts, actions }) }] }),
          })
          const body = await upstream.json() as { content?: { type: string; text?: string }[]; error?: { message?: string } }
          if (!upstream.ok) return send(502, { error: body.error?.message ?? 'The language model request failed' })
          return send(200, { text: body.content?.filter(c => c.type === 'text').map(c => c.text).join('\n') ?? '' })
        } catch (e) {
          return send(500, { error: e instanceof Error ? e.message : 'Unexpected error' })
        }
      })
    },
  }
}

export default defineConfig({
  plugins: [briefProxy()],
  server: {
    fs: {
      deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/.aws/**', '**/data/**',
        '**/.staging/**', '**/strep-a-synthetic/**', '**/*.zip', '**/*.csv', '**/*.tsv', '**/gas_poct_hl7_messages.txt'],
    },
  },
})
