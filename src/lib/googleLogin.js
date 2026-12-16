import { SocialLogin } from '@capgo/capacitor-social-login'
import { supabase } from './supabase'

// The Web-application OAuth client — the same one pasted into Supabase's Google
// provider, because Supabase checks the ID token's `aud` against it. Not a secret.
// Unset means Google sign-in isn't configured, and Auth hides the button.
export const GOOGLE_WEB_CLIENT_ID = import.meta.env.VITE_GOOGLE_WEB_CLIENT_ID

const sha256Hex = async (s) => {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))
    return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

let ready
const init = () => (ready ??= SocialLogin.initialize({
    google: {
        webClientId: GOOGLE_WEB_CLIENT_ID,
        // Web: a fixed redirect, so Google Cloud needs one URI per origin instead of
        // one per page the button could be clicked on.
        redirectUrl: window.location.origin,
        // Android: only the ID token is needed. Skipping the extra authorize step
        // avoids a hang on a stock BridgeActivity; accessToken comes back null.
        skipAuthOnlyAuthorizationAfterSignIn: true,
    },
}).catch((e) => { ready = undefined; throw e }))

/**
 * Google sign-in without the Supabase-hosted redirect, so the consent screen shows
 * this app's name instead of <project>.supabase.co. Android uses Credential Manager,
 * the web a popup; either way Google hands back an ID token and Supabase trusts it.
 *
 * Resolves with supabase.auth.signInWithIdToken's `{ data, error }`. Rejects with
 * `code === 'USER_CANCELLED'` when the person dismisses the picker.
 */
export async function signInWithGoogle() {
    await init()
    // Google gets the hash, Supabase the raw value: it re-hashes and compares with the
    // token's nonce claim, which is what stops a stolen ID token being replayed.
    const nonce = crypto.randomUUID()
    const { result } = await SocialLogin.login({
        provider: 'google',
        options: { nonce: await sha256Hex(nonce) },
    })
    if (!result.idToken) throw new Error('Google returned no ID token')
    return supabase.auth.signInWithIdToken({ provider: 'google', token: result.idToken, nonce })
}
