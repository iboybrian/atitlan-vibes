
import { useState, useEffect } from 'react'
import { supabase } from '../lib/supabase'
import { useNavigate } from 'react-router-dom'
import { Shield, X } from 'lucide-react'
import { PHONE_CODES, COUNTRIES } from '../data/constants'
import { useAuth } from '../context/AuthContext'
import { isNative } from '../lib/pushNotifications'
import PrivacyContent from '../components/ui/PrivacyContent'
import { useT } from '../lib/i18n'
import { logSignUp, logLogin } from '../lib/metaEvents'
import { signInWithGoogle, GOOGLE_WEB_CLIENT_ID } from '../lib/googleLogin'

// Shown only once VITE_GOOGLE_WEB_CLIENT_ID is set — without it the button would fail.
const SHOW_GOOGLE_LOGIN = !!GOOGLE_WEB_CLIENT_ID

export default function Auth() {
    const t = useT()
    const { user } = useAuth()
    const [loading, setLoading] = useState(false)
    const [email, setEmail] = useState('')
    const [password, setPassword] = useState('')
    const [confirmPassword, setConfirmPassword] = useState('')
    const [phoneCode, setPhoneCode] = useState('+502')
    const [phoneNumber, setPhoneNumber] = useState('')
    const [country, setCountry] = useState('')
    const [isSignUp, setIsSignUp] = useState(false)
    const [acceptedPrivacy, setAcceptedPrivacy] = useState(false)
    const [showPrivacy, setShowPrivacy] = useState(false)
    const [error, setError] = useState(null)
    const [notice, setNotice] = useState(null)
    const [needsVerify, setNeedsVerify] = useState(false)
    const navigate = useNavigate()

    // Landing here already signed in (back button, stale tab) — bounce home
    useEffect(() => {
        if (user) navigate('/')
    }, [user, navigate])

    const handleAuth = async (e) => {
        e.preventDefault()
        setLoading(true)
        setError(null)
        setNotice(null)
        setNeedsVerify(false)

        if (isSignUp && !acceptedPrivacy) {
            setError(t('auth.mustAcceptPrivacy'))
            setLoading(false)
            return
        }

        if (isSignUp && password !== confirmPassword) {
            setError(t('auth.passwordsMismatch'))
            setLoading(false)
            return
        }

        try {
            if (isSignUp) {
                const { error } = await supabase.auth.signUp({
                    email,
                    password,
                    // Goes to auth.users.raw_user_meta_data. Written here rather than to
                    // public.users because with email confirmation on there is no session
                    // yet, so an insert would be blocked by RLS.
                    options: {
                        // Without this the link always points at the dashboard Site URL,
                        // which sends local dev signups to production.
                        emailRedirectTo: window.location.origin,
                        data: { phone: `${phoneCode} ${phoneNumber.trim()}`, country }
                    }
                })
                if (error) throw error
                logSignUp('email')
                setNotice(t('auth.confirmSent', { email }))
            } else {
                const { error } = await supabase.auth.signInWithPassword({
                    email,
                    password,
                })
                if (error) throw error
                logLogin('email')
                navigate('/')
            }
        } catch (error) {
            // Supabase issues no session until the address is confirmed. Its own wording
            // ("Email not confirmed") reads like a bug report, so say it plainly and
            // offer the way out — the link expires and the address can't be reused.
            if (error.code === 'email_not_confirmed' || error.message === 'Email not confirmed') {
                setError(t('auth.confirmFirst'))
                setNeedsVerify(true)
            } else {
                setError(error.message)
            }
        } finally {
            setLoading(false)
        }
    }

    const handleResend = async () => {
        setLoading(true)
        setError(null)

        const { error } = await supabase.auth.resend({
            type: 'signup',
            email,
            options: { emailRedirectTo: window.location.origin }
        })

        setLoading(false)
        if (error) return setError(error.message)

        setNeedsVerify(false)
        setNotice(t('auth.verificationSent'))
    }

    const handleForgotPassword = async () => {
        if (!email) return setError(t('auth.emailFirst'))

        setLoading(true)
        setError(null)
        setNotice(null)

        const { error } = await supabase.auth.resetPasswordForEmail(email, {
            // Native reuses the OAuth deep link — main.jsx tells the two apart by
            // redirectType and forwards to /reset-password. On web the path itself
            // is the signal, since detectSessionInUrl drops redirectType.
            redirectTo: isNative()
                ? 'com.atitlanvibes://auth'
                : `${window.location.origin}/reset-password`
        })

        setLoading(false)
        if (error) return setError(error.message)

        // PKCE keeps the code_verifier in the browser that asked, so the link only
        // works on this device — say so or people open it on a laptop and it dies.
        setNotice(t('auth.resetSent', { email }))
    }

    const handleGoogleLogin = async () => {
        // Google on the sign-up tab creates the account outright, so it needs the
        // same consent. On the log-in tab there is nothing to consent to yet.
        if (isSignUp && !acceptedPrivacy) {
            return setError(t('auth.mustAcceptPrivacy'))
        }

        setLoading(true)
        setError(null)
        try {
            const { data, error } = await signInWithGoogle()
            if (error) throw error
            // Google gives no separate sign-up path: a first login is a sign-up. A brand-new
            // auth user has last_sign_in_at within moments of created_at. Timestamps only.
            const u = data?.user
            if (u && Math.abs(new Date(u.last_sign_in_at) - new Date(u.created_at)) < 60000) logSignUp('google')
            logLogin('google')
            // The `user` effect above takes the session from here and navigates home.
        } catch (err) {
            if (err?.code === 'USER_CANCELLED') return
            console.error('Google login error:', err)
            setError(err.message)
        } finally {
            setLoading(false)
        }
    }

    return (
        <div className="flex flex-col items-center justify-center min-h-[80vh] px-6">
            <div className="w-full max-w-sm">
                <div className="text-center mb-10">
                    <h1 className="text-3xl font-black mb-2 text-gray-900 dark:text-white">
                        {isSignUp ? t('auth.createAccount') : t('auth.welcomeBack')}
                    </h1>
                    <p className="text-gray-500 dark:text-gray-400">
                        {isSignUp ? t('auth.joinCommunity') : t('auth.signInToPost')}
                    </p>
                </div>

                {notice && (
                    <div className="bg-green-50 dark:bg-green-900/30 text-green-700 dark:text-green-300 p-3 rounded-lg text-sm mb-6 text-center border border-green-100 dark:border-green-700/50">
                        {notice}
                    </div>
                )}

                {error && (
                    <div className="bg-red-50 dark:bg-red-900/30 text-red-500 dark:text-red-300 p-3 rounded-lg text-sm mb-6 text-center border border-red-100 dark:border-red-700/50">
                        {error}
                        {needsVerify && (
                            <button
                                type="button"
                                onClick={handleResend}
                                disabled={loading}
                                className="block w-full mt-2 font-bold underline underline-offset-2 disabled:opacity-50"
                            >
                                {t('auth.resend')}
                            </button>
                        )}
                    </div>
                )}

                <form onSubmit={handleAuth} className="space-y-4">
                    <div>
                        <input
                            type="email"
                            placeholder={t('auth.email')}
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            className="w-full p-4 bg-white dark:bg-slate-800 text-gray-900 dark:text-gray-100 placeholder:text-gray-400 dark:placeholder:text-gray-500 rounded-xl border border-gray-100 dark:border-slate-700 focus:border-turquoise outline-none transition-colors"
                            required
                        />
                    </div>
                    <div>
                        <input
                            type="password"
                            placeholder={t('auth.password')}
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            className="w-full p-4 bg-white dark:bg-slate-800 text-gray-900 dark:text-gray-100 placeholder:text-gray-400 dark:placeholder:text-gray-500 rounded-xl border border-gray-100 dark:border-slate-700 focus:border-turquoise outline-none transition-colors"
                            required
                        />
                    </div>

                    {isSignUp && (
                        <div className="animate-in fade-in slide-in-from-top-2 duration-300 space-y-4">
                            <input
                                type="password"
                                placeholder={t('auth.confirmPassword')}
                                value={confirmPassword}
                                onChange={(e) => setConfirmPassword(e.target.value)}
                                className="w-full p-4 bg-white dark:bg-slate-800 text-gray-900 dark:text-gray-100 placeholder:text-gray-400 dark:placeholder:text-gray-500 rounded-xl border border-gray-100 dark:border-slate-700 focus:border-turquoise outline-none transition-colors"
                                required
                            />

                            {/* Phone is only collected here — OAuth sign-ups never see this form */}
                            <div className="flex gap-3">
                                <select
                                    value={phoneCode}
                                    onChange={(e) => setPhoneCode(e.target.value)}
                                    className="w-[110px] p-4 bg-white dark:bg-slate-800 text-gray-900 dark:text-gray-100 placeholder:text-gray-400 dark:placeholder:text-gray-500 rounded-xl border border-gray-100 dark:border-slate-700 focus:border-turquoise outline-none transition-colors appearance-none cursor-pointer"
                                >
                                    {PHONE_CODES.map(c => (
                                        <option key={c.code} value={c.code}>
                                            {c.flag} {c.code}
                                        </option>
                                    ))}
                                </select>
                                <input
                                    type="tel"
                                    placeholder={t('auth.phoneNumber')}
                                    value={phoneNumber}
                                    onChange={(e) => setPhoneNumber(e.target.value)}
                                    pattern="[0-9\s\-]{6,15}"
                                    title={t('auth.phoneHint')}
                                    className="flex-1 min-w-0 p-4 bg-white dark:bg-slate-800 text-gray-900 dark:text-gray-100 placeholder:text-gray-400 dark:placeholder:text-gray-500 rounded-xl border border-gray-100 dark:border-slate-700 focus:border-turquoise outline-none transition-colors"
                                    required
                                />
                            </div>

                            <select
                                value={country}
                                onChange={(e) => setCountry(e.target.value)}
                                required
                                className="w-full p-4 bg-white dark:bg-slate-800 text-gray-900 dark:text-gray-100 rounded-xl border border-gray-100 dark:border-slate-700 focus:border-turquoise outline-none transition-colors appearance-none cursor-pointer"
                            >
                                <option value="" disabled>{t('auth.country')}</option>
                                {COUNTRIES.map(c => (
                                    <option key={c} value={c}>{c}</option>
                                ))}
                            </select>

                            {/* Consent gate. `required` lets the browser block the submit
                                natively; the state is what also gates the Google button,
                                which sits outside this form. */}
                            <label className="flex items-start gap-3 px-1 cursor-pointer">
                                <input
                                    type="checkbox"
                                    checked={acceptedPrivacy}
                                    onChange={(e) => setAcceptedPrivacy(e.target.checked)}
                                    required
                                    className="mt-0.5 w-4 h-4 flex-shrink-0 accent-turquoise cursor-pointer"
                                />
                                <span className="text-sm text-gray-500 dark:text-gray-400 leading-snug">
                                    {t('auth.acceptPrivacy')}{' '}
                                    {/* A modal, not a route: navigating away would wipe the
                                        half-filled form, and in the APK the origin is
                                        https://localhost so a new tab lands nowhere. */}
                                    <button
                                        type="button"
                                        onClick={(e) => {
                                            e.preventDefault() // the label would toggle the box
                                            setShowPrivacy(true)
                                        }}
                                        className="text-turquoise font-bold underline underline-offset-2"
                                    >
                                        {t('auth.privacyLink')}
                                    </button>
                                </span>
                            </label>
                        </div>
                    )}

                    <button
                        type="submit"
                        disabled={loading}
                        className="w-full bg-turquoise text-white font-bold p-4 rounded-xl shadow-lg hover:shadow-xl transition-all active:scale-95 disabled:opacity-50"
                    >
                        {loading ? t('auth.processing') : isSignUp ? t('common.signUp') : t('common.logIn')}
                    </button>

                    {!isSignUp && (
                        <button
                            type="button"
                            onClick={handleForgotPassword}
                            disabled={loading}
                            className="w-full text-center text-sm text-gray-500 dark:text-gray-400 hover:text-turquoise font-medium disabled:opacity-50"
                        >
                            {t('auth.forgotPassword')}
                        </button>
                    )}
                </form>

                {SHOW_GOOGLE_LOGIN && (
                    <div className="mt-8">
                        <div className="relative">
                            <div className="absolute inset-0 flex items-center">
                                <div className="w-full border-t border-gray-200 dark:border-slate-700"></div>
                            </div>
                            <div className="relative flex justify-center text-sm">
                                {/* The background has to match the page, not the card — it's masking the rule behind it */}
                                <span className="px-2 bg-[#F5F5F0] dark:bg-slate-900 text-gray-400 dark:text-gray-500">{t('auth.orContinue')}</span>
                            </div>
                        </div>

                        <div className="mt-6">
                            <button
                                onClick={handleGoogleLogin}
                                disabled={loading}
                                type="button"
                                className="w-full flex items-center justify-center gap-2 px-4 py-3 bg-white dark:bg-slate-800 border border-gray-100 dark:border-slate-700 rounded-xl hover:bg-gray-50 dark:hover:bg-slate-700 transition-colors shadow-sm text-sm font-medium text-gray-600 dark:text-gray-200 disabled:opacity-50"
                            >
                                {/* Google Icon SVG */}
                                <svg width="18" height="18" viewBox="0 0 18 18" xmlns="http://www.w3.org/2000/svg">
                                    <path d="M17.64 9.2c0-.637-.057-1.251-.164-1.84H9v3.481h4.844a4.14 4.14 0 0 1-1.796 2.716v2.259h2.908c1.702-1.567 2.684-3.875 2.684-6.615z" fill-rule="evenodd" fill-opacity="1" fill="#4285F4" stroke="none"></path>
                                    <path d="M9 18c2.43 0 4.467-.806 5.956-2.18l-2.908-2.259c-.806.54-1.837.86-3.048.86-2.344 0-4.328-1.584-5.035-3.715H.957v2.332A8.997 8.997 0 0 0 9 18z" fill-rule="evenodd" fill-opacity="1" fill="#34A853" stroke="none"></path>
                                    <path d="M3.964 10.71A5.41 5.41 0 0 1 3.682 9c0-.593.102-1.17.282-1.71V4.958H.957A8.996 8.996 0 0 0 0 9c0 1.452.348 2.827.957 4.042l3.007-2.332z" fill-rule="evenodd" fill-opacity="1" fill="#FBBC05" stroke="none"></path>
                                    <path d="M9 3.58c1.321 0 2.508.454 3.44 1.345l2.582-2.58C13.463.891 11.426 0 9 0A8.997 8.997 0 0 0 .957 4.958L3.965 7.29C4.672 5.163 6.656 3.58 9 3.58z" fill-rule="evenodd" fill-opacity="1" fill="#EA4335" stroke="none"></path>
                                </svg>
                                Google
                            </button>
                        </div>
                    </div>
                )}

                <div className="mt-8 text-center">
                    <button
                        onClick={() => {
                            setIsSignUp(!isSignUp)
                            setAcceptedPrivacy(false)
                            setError(null)
                            setNotice(null)
                            setNeedsVerify(false)
                        }}
                        className="text-gray-500 dark:text-gray-400 hover:text-turquoise font-medium text-sm"
                    >
                        {isSignUp ? t('auth.haveAccount') : t('auth.noAccount')}
                    </button>
                </div>
            </div>

            {/* z-50 = modal tier, above the Header/TownFooter chrome at z-40 */}
            {showPrivacy && (
                <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
                    <div className="bg-[#F5F5F0] dark:bg-slate-900 rounded-3xl w-full max-w-lg max-h-[85vh] flex flex-col overflow-hidden shadow-2xl animate-in zoom-in-95 duration-200">
                        <div className="flex items-center justify-between gap-3 px-5 py-4 bg-white dark:bg-slate-800 border-b border-gray-100 dark:border-slate-700">
                            <div className="flex items-center gap-3 min-w-0">
                                <Shield size={20} className="text-turquoise flex-shrink-0" />
                                <h2 className="font-black text-gray-900 dark:text-white truncate">{t('privacy.title')}</h2>
                            </div>
                            <button
                                type="button"
                                onClick={() => setShowPrivacy(false)}
                                className="p-2 -mr-2 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 flex-shrink-0"
                            >
                                <X size={20} />
                            </button>
                        </div>

                        <div className="overflow-y-auto px-4 pt-4 flex-1">
                            <PrivacyContent />
                        </div>

                        <div className="px-4 py-3 bg-white dark:bg-slate-800 border-t border-gray-100 dark:border-slate-700 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
                            <button
                                type="button"
                                onClick={() => {
                                    setAcceptedPrivacy(true)
                                    setShowPrivacy(false)
                                }}
                                className="w-full py-3 bg-turquoise text-white font-bold rounded-xl shadow-md hover:shadow-lg transition-all active:scale-[0.98]"
                            >
                                {t('auth.acceptAndClose')}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    )
}
