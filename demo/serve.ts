#!/usr/bin/env bun
/** The built page as GitHub Pages has it: below /formhouse/. `bun run demo:serve`, another port with PORT. */
const folder = `${import.meta.dir}/dist`
const server = Bun.serve({
  hostname: 'localhost',
  port: Number(process.env.PORT ?? 4180),
  async fetch(request) {
    const { pathname } = new URL(request.url)
    if (!pathname.startsWith('/formhouse/')) return Response.redirect('/formhouse/')
    const file = Bun.file(`${folder}/${pathname.slice('/formhouse/'.length) || 'index.html'}`)
    return (await file.exists()) ? new Response(file) : new Response('Not found', { status: 404 })
  },
})
console.log(`${server.url}formhouse/`)
