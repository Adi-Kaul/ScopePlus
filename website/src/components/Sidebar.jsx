import { NavLink, useNavigate } from "react-router-dom"
import { signOut } from "firebase/auth"
import { auth } from "../firebase"
import { useAuth } from "../hooks/useAuth"

const NAV = [
  { label: "Dashboard", path: "/dashboard", icon: "▦" },
  { label: "Classes", path: "/classes", icon: "⊞" },
  { label: "Quiz", path: "/quiz", icon: "✎" },
  { label: "AI Tutor", path: "/chat", icon: "💬" },
]

export default function Sidebar() {
  const { user } = useAuth()
  const navigate = useNavigate()

  async function handleLogout() {
    await signOut(auth)
    navigate("/auth")
  }

  return (
    <aside className="fixed top-0 left-0 h-screen w-[220px] bg-bg-secondary border-r border-border-subtle flex flex-col z-40">
      {/* Logo */}
      <div className="px-4 py-5 border-b border-border-subtle">
        <span className="text-text-primary font-semibold text-xl">
          <span className="text-accent-purple mr-1.5">✦</span> ScopePlus
        </span>
      </div>

      {/* Main nav */}
      <nav className="flex-1 p-3 overflow-y-auto">
        <p className="text-text-muted text-xs uppercase tracking-widest font-medium px-3 mb-2 mt-1">
          Main
        </p>
        {NAV.map(({ label, path, icon }) => (
          <NavLink
            key={path}
            to={path}
            className={({ isActive }) =>
              `flex items-center gap-3 px-3 py-2 rounded-lg text-sm transition-all mb-0.5 ${
                isActive
                  ? "bg-bg-tertiary text-text-primary"
                  : "text-text-secondary hover:bg-bg-tertiary hover:text-text-primary"
              }`
            }
          >
            <span className="text-xs">{icon}</span>
            {label}
          </NavLink>
        ))}
      </nav>

      {/* Account */}
      <div className="p-3 border-t border-border-subtle">
        <p className="text-text-muted text-xs uppercase tracking-widest font-medium px-3 mb-2">
          Account
        </p>
        {user && (
          <p className="text-text-muted text-xs px-3 mb-2 truncate" title={user.email}>
            {user.email}
          </p>
        )}
        <button
          onClick={handleLogout}
          className="w-full text-left flex items-center gap-3 px-3 py-2 rounded-lg text-sm text-text-secondary hover:bg-bg-tertiary hover:text-text-primary transition-all"
        >
          <span className="text-xs">⎋</span> Log out
        </button>
      </div>
    </aside>
  )
}
