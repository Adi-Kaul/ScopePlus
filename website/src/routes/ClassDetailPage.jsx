import { useParams, useNavigate } from "react-router-dom"
import { useAuth } from "../hooks/useAuth"
import { useReports } from "../hooks/useReports"
import Layout from "../components/Layout"
import ReportCard from "../components/ReportCard"

function getMostCommonConcept(reports) {
  const freq = {}
  for (const r of reports) {
    for (const c of r.conceptsToRevise || []) {
      freq[c] = (freq[c] || 0) + 1
    }
  }
  let best = null, bestCount = 0
  for (const [c, n] of Object.entries(freq)) {
    if (n > bestCount) { best = c; bestCount = n }
  }
  return best
}

export default function ClassDetailPage() {
  const { courseCode } = useParams()
  const { user } = useAuth()
  const { reports: allReports, loading, error } = useReports(user?.uid, 200)
  const navigate = useNavigate()

  const reports = allReports.filter((r) => r.courseCode === courseCode)
  const className = reports[0]?.className || courseCode
  const topConcept = getMostCommonConcept(reports)

  return (
    <Layout title={className} breadcrumb="Classes">
      {error && <p className="text-accent-red text-sm mb-4">{error}</p>}

      {/* Aggregate stats */}
      {!loading && reports.length > 0 && (
        <div className="flex gap-4 mb-6">
          <div className="bg-bg-secondary border border-border-subtle rounded-lg px-4 py-3">
            <p className="text-text-muted text-xs uppercase tracking-widest font-medium mb-1">
              Assignments Reviewed
            </p>
            <p className="text-text-primary text-xl font-medium">{reports.length}</p>
          </div>
          {topConcept && (
            <div className="bg-bg-secondary border border-border-subtle rounded-lg px-4 py-3">
              <p className="text-text-muted text-xs uppercase tracking-widest font-medium mb-1">
                Top Concept to Revise
              </p>
              <p className="text-text-primary text-sm font-medium">{topConcept}</p>
            </div>
          )}
          <button
            onClick={() => navigate(`/quiz?courseCode=${courseCode}`)}
            className="bg-accent-blue hover:bg-accent-blueHover text-white text-sm px-4 py-2 rounded-lg transition-colors self-center ml-auto"
          >
            Practice This Class
          </button>
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {[...Array(3)].map((_, i) => (
            <div key={i} className="h-36 bg-bg-secondary border border-border-subtle rounded-lg animate-pulse" />
          ))}
        </div>
      ) : reports.length === 0 ? (
        <div className="text-center py-20">
          <p className="text-text-muted text-sm">No reports found for this class.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {reports.map((r) => (
            <ReportCard key={r.id} report={r} />
          ))}
        </div>
      )}
    </Layout>
  )
}
