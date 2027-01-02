#!/usr/bin/env bun
/** The built page as GitHub Pages has it: below /formhouse/. `bun run demo:serve`, another port with PORT. */
import { resolve, sep } from 'node:path'

const folder = resolve(import.meta.dir, 'dist')
const prefix = folder.endsWith(sep) ? folder : `${folder}${sep}`
const server = Bun.serve({
  hostname: 'localhost',
  port: Number(process.env.PORT ?? 4180),
  async fetch(request) {
    const { pathname } = new URL(request.url)
    if (!pathname.startsWith('/formhouse/')) return Response.redirect('/formhouse/')
    let rel: string
    try {
      rel = decodeURIComponent(pathname.slice('/formhouse/'.length)) || 'index.html'
    } catch {
      return new Response('Bad request', { status: 400 })
    }
    const target = resolve(folder, rel)
    if (!target.startsWith(prefix)) return new Response('Not found', { status: 404 })
    const file = Bun.file(target)
    return (await file.exists()) ? new Response(file) : new Response('Not found', { status: 404 })
  },
})
console.log(`${server.url}formhouse/`)
