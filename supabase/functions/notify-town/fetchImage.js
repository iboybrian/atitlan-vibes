/**
 * Fetch an image whose URL an organizer typed (events.cover_image), for
 * api/og.js (Node) and the notify-town emails (Deno). Plain .js so both
 * runtimes and `npm run check` share it, like creatorEmail.js.
 *
 * The URL is untrusted, so the server must not become a way to reach hosts
 * the organizer can't: every hop, redirects included, has to be https on the
 * default port to a real domain name. Redirects can't simply be refused:
 * Drive's uc?export=view and Dropbox's ?raw=1 links always redirect.
 * The size cap is enforced while reading, not after buffering the whole body.
 *
 * Returns { type, bytes } (bytes a Uint8Array) or null on any failure.
 */

const MAX_REDIRECTS = 3

/** https, default port, a dotted domain name: no IP literals, no local names. */
export function isPublicHttps(raw) {
    let u
    try { u = new URL(raw) } catch { return false }
    if (u.protocol !== 'https:' || u.port !== '' || u.username || u.password) return false
    const host = u.hostname.toLowerCase()
    // URL() already turns 2130706433 / 0x7f.1 into dotted IPv4, so this catches them.
    if (host.startsWith('[') || /^\d+\.\d+\.\d+\.\d+$/.test(host)) return false
    if (!host.includes('.') || /(^|\.)(localhost|local|internal|localdomain)$/.test(host)) return false
    return true
}

export async function fetchImage(url, { types, maxBytes, timeoutMs = 6000 }) {
    const ctl = new AbortController()
    const timer = setTimeout(() => ctl.abort(), timeoutMs)
    try {
        let res
        for (let hop = 0; ; hop++) {
            if (hop > MAX_REDIRECTS || !isPublicHttps(url)) return null
            res = await fetch(url, { signal: ctl.signal, redirect: 'manual' })
            const next = res.status >= 300 && res.status < 400 ? res.headers.get('location') : null
            if (!next) break
            url = new URL(next, url).href
        }

        const type = (res.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase()
        if (!res.ok || !types.includes(type) || !res.body) return null
        if (Number(res.headers.get('content-length')) > maxBytes) return null

        const chunks = []
        let size = 0
        for await (const chunk of res.body) {
            size += chunk.length
            if (size > maxBytes) return null
            chunks.push(chunk)
        }
        const bytes = new Uint8Array(size)
        let at = 0
        for (const c of chunks) { bytes.set(c, at); at += c.length }
        return { type, bytes }
    } catch {
        return null
    } finally {
        clearTimeout(timer)
        ctl.abort() // drops a body we stopped reading early
    }
}
