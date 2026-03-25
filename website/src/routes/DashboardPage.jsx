import { useState, useMemo } from "react"
import { useAuth } from "../hooks/useAuth"
import { useReports } from "../hooks/useReports"
import Layout from "../components/Layout"
import ReportCard from "../components/ReportCard"

function SkeletonCard() {
  return (
    <div className="bg-bg-secondary border border-border-subtle rounded-lg p-6 space-y-4">
      <div className="flex justify-between">
        <div className="space-y-2">
          <div className="h-5 w-40 bg-bg-tertiary animate-pulse rounded" />
          <div className="h-4 w-28 bg-bg-tertiary animate-pulse rounded" />
        </div>
        <div className="h-5 w-20 bg-bg-tertiary animate-pulse rounded" />
      </div>
      <div className="h-1.5 w-full bg-bg-tertiary animate-pulse rounded-full" />
      <div className="flex gap-2">
        <div className="h-6 w-24 bg-bg-tertiary animate-pulse rounded-full" />
        <div className="h-6 w-20 bg-bg-tertiary animate-pulse rounded-full" />
      </div>
    </div>
  )
}

export default function DashboardPage() {
  const { user } = useAuth()
  const { reports, loading, error } = useReports(user?.uid)
  const [search, setSearch] = useState("")

  const filteredReports = useMemo(() => {
    if (!search.trim()) return reports
    const q = search.toLowerCase().trim()
    return reports.filter((r) => {
      const matchName = (r.assignmentName || "").toLowerCase().includes(q)
      const matchClass = (r.className || "").toLowerCase().includes(q)
      const concepts = (r.conceptsToRevise || []).map((c) => c.toLowerCase())
      const matchTag = concepts.some((c) => c.includes(q))
      return matchName || matchClass || matchTag
    })
  }, [reports, search])

  return (
    <Layout title="Recent Reports">
      {error && (
        <p className="text-accent-red text-sm mb-4">{error}</p>
      )}

      {!loading && reports.length > 0 && (
        <div className="mb-6">
          <input
            type="text"
            placeholder="Search by assignment, class, or concept tag…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full max-w-md bg-[#2a2a2a] text-text-primary placeholder-text-muted text-base px-4 py-3 rounded-lg border border-border-subtle focus:outline-none focus:border-border-default"
          />
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 justify-start">
          {[...Array(4)].map((_, i) => <SkeletonCard key={i} />)}
        </div>
      ) : reports.length === 0 ? (
        <div className="text-center py-20">
          <p className="text-accent-purple text-2xl mb-3">✦</p>
          <h2 className="text-text-primary text-base font-medium mb-2">No reports yet</h2>
          <p className="text-text-muted text-sm max-w-sm mx-auto">
            Open a graded Gradescope assignment and click &ldquo;Generate Review&rdquo; to get started.
          </p>
        </div>
      ) : filteredReports.length === 0 ? (
        <p className="text-text-muted text-base">No reports match your search.</p>
      ) : (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 justify-start">
          {filteredReports.map((r) => (
            <ReportCard key={r.id} report={r} />
          ))}
        </div>
      )}
    </Layout>
  )
}
