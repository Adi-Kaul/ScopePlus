import { useState, useMemo } from "react"
import { useNavigate } from "react-router-dom"
import { format } from "date-fns"
import { useAuth } from "../hooks/useAuth"
import { useReports } from "../hooks/useReports"
import Layout from "../components/Layout"

function groupByClass(reports) {
  const map = {}
  for (const r of reports) {
    const key = r.courseCode || "unknown"
    if (!map[key]) {
      map[key] = {
        courseCode: key,
        className: r.className,
        reports: [],
        latestDate: null,
      }
    }
    map[key].reports.push(r)
    const ts = r.generatedAt?.toDate?.() || new Date(r.generatedAt)
    if (!map[key].latestDate || ts > map[key].latestDate) {
      map[key].latestDate = ts
    }
  }
  return Object.values(map).sort((a, b) => b.latestDate - a.latestDate)
}

export default function ClassesPage() {
  const { user } = useAuth()
  const { reports, loading, error } = useReports(user?.uid, 200)
  const navigate = useNavigate()
  const [search, setSearch] = useState("")

  const classes = useMemo(() => groupByClass(reports), [reports])
  const filteredClasses = useMemo(() => {
    if (!search.trim()) return classes
    const q = search.toLowerCase().trim()
    return classes.filter((cls) => {
      const matchName = (cls.className || "").toLowerCase().includes(q)
      const matchCode = (cls.courseCode || "").toLowerCase().includes(q)
      const allConcepts = cls.reports.flatMap((r) => r.conceptsToRevise || [])
      const matchTag = allConcepts.some((c) => c.toLowerCase().includes(q))
      return matchName || matchCode || matchTag
    })
  }, [classes, search])

  return (
    <Layout title="Classes">
      {error && <p className="text-accent-red text-sm mb-4">{error}</p>}

      {!loading && classes.length > 0 && (
        <div className="mb-6">
          <input
            type="text"
            placeholder="Search by class name, code, or concept tag…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full max-w-md bg-[#2a2a2a] text-text-primary placeholder-text-muted text-base px-4 py-3 rounded-lg border border-border-subtle focus:outline-none focus:border-border-default"
          />
        </div>
      )}

      {loading ? (
        <div className="space-y-4">
          {[...Array(3)].map((_, i) => (
            <div key={i} className="h-24 bg-bg-secondary border border-border-subtle rounded-lg animate-pulse" />
          ))}
        </div>
      ) : classes.length === 0 ? (
        <div className="text-center py-20">
          <p className="text-accent-purple text-2xl mb-3">⊞</p>
          <h2 className="text-text-primary text-base font-medium mb-2">No classes yet</h2>
          <p className="text-text-muted text-sm">Generate reviews for Gradescope assignments to see them organized here.</p>
        </div>
      ) : filteredClasses.length === 0 ? (
        <p className="text-text-muted text-base">No classes match your search.</p>
      ) : (
        <div className="space-y-4">
          {filteredClasses.map((cls) => {
            let dateStr = ""
            try { dateStr = format(cls.latestDate, "MMM d, yyyy") } catch {}

            return (
              <div
                key={cls.courseCode}
                onClick={() => navigate(`/classes/${cls.courseCode}`)}
                className="bg-bg-secondary border border-border-subtle rounded-lg p-6 cursor-pointer hover:border-border-default transition-all group flex items-center justify-between min-h-[100px]"
              >
                <div>
                  <h3 className="text-text-primary font-medium text-base group-hover:text-white transition-colors">
                    {cls.className}
                  </h3>
                  <p className="text-text-muted text-sm mt-2">
                    {cls.reports.length} report{cls.reports.length !== 1 ? "s" : ""}
                  </p>
                </div>
                <div className="text-right flex items-center gap-3">
                  <p className="text-text-muted text-sm">Last edited {dateStr}</p>
                  <svg
                    className="w-5 h-5 text-text-muted shrink-0"
                    fill="none" stroke="currentColor" viewBox="0 0 24 24"
                  >
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                  </svg>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </Layout>
  )
}
