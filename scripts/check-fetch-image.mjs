/**
 * Organizer image fetch: node scripts/check-fetch-image.mjs
 *
 * cover_image is typed by strangers and fetched by our servers (api/og.js,
 * notify-town emails). Pin that only public https hosts pass, every redirect
 * hop is re-checked, and the size cap holds even without a content-length.
 */
import assert from 'node:assert/strict'
import { isPublicHttps, fetchImage } from '../supabase/functions/notify-town/fetchImage.js'

for (const ok of [
    'https://x.supabase.co/storage/v1/object/public/events/a.jpg',
    'https://drive.google.com/uc?export=view&id=abc',
    'https://www.dropbox.com/s/a/b.jpg?raw=1',
]) assert.ok(isPublicHttps(ok), ok)

for (const bad of [
    'http://example.com/a.jpg',
    'https://169.254.169.254/latest/meta-data/',
    'https://127.0.0.1/a.png',
    'https://2130706433/a.png',
    'https://0x7f.1/a.png',
    'https://[::1]/a.png',
    'https://localhost/a.png',
    'https://db.internal/a.png',
    'https://printer.local/a.png',
    'https://intranet/a.png',
    'https://example.com:8443/a.png',
    'https://user:pw@example.com/a.png',
    'file:///etc/passwd',
    'not a url',
]) assert.ok(!isPublicHttps(bad), bad)

// Stub fetch: a map of URL -> response.
const realFetch = globalThis.fetch
function stub(routes) {
    globalThis.fetch = async (url) => {
        const r = routes[url]
        if (!r) throw new Error(`unexpected fetch ${url}`)
        return r()
    }
}
const png = (n, headers = {}) => () => new Response(new Uint8Array(n), { headers: { 'content-type': 'image/png', ...headers } })
const redirect = (to) => () => new Response(null, { status: 302, headers: { location: to } })
const opts = { types: ['image/png'], maxBytes: 100 }

try {
    stub({ 'https://a.com/p': png(10) })
    assert.equal((await fetchImage('https://a.com/p', opts)).bytes.length, 10)

    // Redirect to a public host is followed (Drive / Dropbox do this).
    stub({ 'https://a.com/p': redirect('https://b.com/q'), 'https://b.com/q': png(10) })
    assert.equal((await fetchImage('https://a.com/p', opts)).type, 'image/png')

    // Redirect to an internal address is refused, never fetched.
    stub({ 'https://a.com/p': redirect('http://169.254.169.254/latest/meta-data/') })
    assert.equal(await fetchImage('https://a.com/p', opts), null)

    // Redirect loop stops.
    stub({ 'https://a.com/p': redirect('https://a.com/p') })
    assert.equal(await fetchImage('https://a.com/p', opts), null)

    // Over the cap, with and without content-length.
    stub({ 'https://a.com/p': png(101) })
    assert.equal(await fetchImage('https://a.com/p', opts), null)
    stub({ 'https://a.com/p': png(101, { 'content-length': '' }) })
    assert.equal(await fetchImage('https://a.com/p', opts), null)

    // Wrong type.
    stub({ 'https://a.com/p': () => new Response('<html>', { headers: { 'content-type': 'text/html' } }) })
    assert.equal(await fetchImage('https://a.com/p', opts), null)
} finally {
    globalThis.fetch = realFetch
}

console.log('fetchImage: ok')
