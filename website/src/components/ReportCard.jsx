import { useNavigate } from "react-router-dom"
import { format } from "date-fns"
import ConceptBadge from "./ConceptBadge"

function scoreColor(pct) {
  if (pct >= 0.8) return "bg-accent-green"
  if (pct >= 0.5) return "bg-accent-amber"
  return "bg-accent-red"
}

const MAX_VISIBLE_CONCEPTS = 3

export default function ReportCard({ report }) {
  const navigate = useNavigate()
  const pct = report.maxScore > 0 ? report.totalScore / report.maxScore : 0
  const pctDisplay = Math.round(pct * 100)

  let dateStr = ""
  try {
    const ts = report.generatedAt?.toDate?.() || new Date(report.generatedAt)
    dateStr = format(ts, "MMM d, yyyy")
  } catch {}

  const concepts = report.conceptsToRevise || []
  const visibleConcepts = concepts.slice(0, MAX_VISIBLE_CONCEPTS)
  const extraCount = concepts.length - MAX_VISIBLE_CONCEPTS

  return (
    <div
      onClick={() => navigate(`/report/${report.id}`)}
      className="bg-bg-secondary border border-border-subtle rounded-lg p-6 cursor-pointer hover:border-border-default transition-all group"
    >
      <div className="flex items-start justify-between gap-4 mb-4">
        <div className="min-w-0 flex-1">
          <h3 className="text-text-primary font-medium text-base group-hover:text-white transition-colors">
            {report.assignmentName}
          </h3>
          <p className="text-text-muted text-sm mt-1">{report.className}</p>
        </div>
        <div className="text-right shrink-0">
          <p className="text-text-primary text-base font-semibold">
            {report.totalScore} / {report.maxScore}
          </p>
          <p className="text-text-muted text-sm">{pctDisplay}%</p>
        </div>
      </div>

      {/* Score bar */}
      <div className="w-full h-1.5 bg-bg-tertiary rounded-full mb-4">
        <div
          className={`h-1.5 rounded-full transition-all ${scoreColor(pct)}`}
          style={{ width: `${pctDisplay}%` }}
        />
      </div>

      {/* Concept badges */}
      {concepts.length > 0 && (
        <div className="flex flex-wrap gap-2 mb-4">
          {visibleConcepts.map((c) => (
            <ConceptBadge key={c} concept={c} />
          ))}
          {extraCount > 0 && (
            <span className="text-text-muted text-sm inline-flex items-center px-2 py-0.5 rounded-full border border-border-subtle">
              … +{extraCount} more
            </span>
          )}
        </div>
      )}

      <p className="text-text-muted text-sm">{dateStr}</p>
    </div>
  )
}
