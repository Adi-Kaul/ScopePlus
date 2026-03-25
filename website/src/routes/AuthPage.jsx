import { useState } from "react"
import { useNavigate, useLocation } from "react-router-dom"
import {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
} from "firebase/auth"
import { doc, setDoc, serverTimestamp } from "firebase/firestore"
import { auth, db } from "../firebase"
import { postTokenToExtension } from "../lib/authBridge"

const AUTH_ERRORS = {
  "auth/user-not-found": "No account found with that email.",
  "auth/wrong-password": "Incorrect password.",
  "auth/invalid-credential": "Incorrect email or password.",
  "auth/email-already-in-use": "An account with this email already exists.",
  "auth/weak-password": "Password must be at least 6 characters.",
  "auth/invalid-email": "Please enter a valid email address.",
}

export default function AuthPage() {
  const [mode, setMode] = useState("login") // "login" | "signup"
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [displayName, setDisplayName] = useState("")
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)
  const navigate = useNavigate()
  const location = useLocation()
  const returnTo = location.state?.from || "/dashboard"

  async function handleSubmit(e) {
    e.preventDefault()
    setError(null)
    setLoading(true)

    try {
      let userCred

      if (mode === "signup") {
        userCred = await createUserWithEmailAndPassword(auth, email, password)
        // Create user doc (non-blocking — don't let Firestore hang block auth flow)
        setDoc(doc(db, "users", userCred.user.uid), {
          displayName: displayName || email.split("@")[0],
          email,
          createdAt: serverTimestamp(),
        }).catch((err) => console.warn("Failed to write user doc:", err))
      } else {
        userCred = await signInWithEmailAndPassword(auth, email, password)
      }

      // Store token + bridge to extension in background — don't block navigation
      userCred.user.getIdToken().then((token) => {
        localStorage.setItem("gr_id_token", token)
        postTokenToExtension(token, userCred.user.uid)
      }).catch(console.warn)

      navigate(returnTo, { replace: true })
    } catch (err) {
      setError(AUTH_ERRORS[err.code] || "Something went wrong. Please try again.")
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen bg-bg-primary flex items-center justify-center p-4">
      <div className="w-full max-w-sm">
        {/* Logo */}
        <div className="text-center mb-8">
          <span className="text-text-primary font-medium text-lg">
            <span className="text-accent-purple mr-1">✦</span> ScopePlus
          </span>
          <p className="text-text-muted text-xs mt-1">AI-powered Gradescope feedback</p>
        </div>

        {/* Card */}
        <div className="bg-bg-secondary border border-border-subtle rounded-xl p-6">
          {/* Mode toggle */}
          <div className="flex bg-bg-tertiary rounded-lg p-1 mb-6">
            <button
              onClick={() => { setMode("login"); setError(null) }}
              className={`flex-1 text-sm py-1.5 rounded-md transition-all ${
                mode === "login"
                  ? "bg-bg-elevated text-text-primary shadow-sm"
                  : "text-text-secondary hover:text-text-primary"
              }`}
            >
              Log in
            </button>
            <button
              onClick={() => { setMode("signup"); setError(null) }}
              className={`flex-1 text-sm py-1.5 rounded-md transition-all ${
                mode === "signup"
                  ? "bg-bg-elevated text-text-primary shadow-sm"
                  : "text-text-secondary hover:text-text-primary"
              }`}
            >
              Sign up
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === "signup" && (
              <div>
                <label className="text-text-secondary text-xs uppercase tracking-widest font-medium block mb-1.5">
                  Name
                </label>
                <input
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Your name"
                  className="w-full bg-bg-primary border border-border-default rounded-lg px-3 py-2.5 text-text-primary text-sm placeholder-text-muted focus:outline-none focus:border-border-strong transition-colors"
                />
              </div>
            )}

            <div>
              <label className="text-text-secondary text-xs uppercase tracking-widest font-medium block mb-1.5">
                Email
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@university.edu"
                required
                className="w-full bg-bg-primary border border-border-default rounded-lg px-3 py-2.5 text-text-primary text-sm placeholder-text-muted focus:outline-none focus:border-border-strong transition-colors"
              />
            </div>

            <div>
              <label className="text-text-secondary text-xs uppercase tracking-widest font-medium block mb-1.5">
                Password
              </label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                required
                className="w-full bg-bg-primary border border-border-default rounded-lg px-3 py-2.5 text-text-primary text-sm placeholder-text-muted focus:outline-none focus:border-border-strong transition-colors"
              />
            </div>

            {error && (
              <p className="text-accent-red text-sm">{error}</p>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full bg-accent-blue hover:bg-accent-blueHover disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm px-4 py-2.5 rounded-lg transition-colors font-medium"
            >
              {loading
                ? "Please wait…"
                : mode === "login"
                ? "Log in"
                : "Create account"}
            </button>
          </form>
        </div>

        <p className="text-center text-text-muted text-xs mt-6">
          After logging in, install the Chrome extension to generate reviews on Gradescope.
        </p>
      </div>
    </div>
  )
}
