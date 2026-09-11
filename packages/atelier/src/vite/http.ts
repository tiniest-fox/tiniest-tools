import type { IncomingMessage, ServerResponse } from 'node:http'
import { isRecord } from '../lib/json.ts'

/** The whole request body as a JSON object. An empty body is an empty object. */
export async function readBody(
  req: IncomingMessage,
  what: string,
): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = []
  for await (const chunk of req) {
    if (typeof chunk === 'string') chunks.push(Buffer.from(chunk, 'utf8'))
    else if (Buffer.isBuffer(chunk)) chunks.push(chunk)
  }

  const text = Buffer.concat(chunks).toString('utf8')
  const body: unknown = JSON.parse(text === '' ? '{}' : text)
  if (!isRecord(body)) throw new Error(`${what} body must be an object`)
  return body
}

export function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.statusCode = status
  res.setHeader('content-type', 'application/json')
  res.end(JSON.stringify(body))
}
