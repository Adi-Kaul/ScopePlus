import Sidebar from "./Sidebar"

export default function Layout({ children, title, breadcrumb }) {
  return (
    <div className="min-h-screen bg-bg-primary">
      <Sidebar />
      <div className="ml-[220px] min-h-screen flex flex-col">
        {/* Top bar */}
        <header className="border-b border-border-subtle px-8 py-5 flex items-center gap-2">
          {breadcrumb && (
            <>
              <span className="text-text-muted text-sm">{breadcrumb}</span>
              <span className="text-text-muted text-sm">/</span>
            </>
          )}
          <h1 className="text-text-primary text-2xl font-semibold">{title}</h1>
        </header>

        {/* Main content */}
        <main className="flex-1 px-8 py-8 max-w-[900px] w-full ml-0">
          {children}
        </main>
      </div>
    </div>
  )
}
