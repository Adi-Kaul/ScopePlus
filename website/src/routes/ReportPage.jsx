import { useParams, useNavigate } from "react-router-dom"
import ReactMarkdown from "react-markdown"
import { useAuth } from "../hooks/useAuth"
import { useReport } from "../hooks/useReports"
import Layout from "../components/Layout"
import ConceptBadge from "../components/ConceptBadge"
import QuestionFeedbackBlock from "../components/QuestionFeedbackBlock"

function StatusBadge({ pct }) {
  if (pct >= 0.8) return <span className="text-xs px-2 py-0.5 rounded-full border bg-accent-green/10 text-accent-green border-accent-green/20">Strong</span>
  if (pct >= 0.5) return <span className="text-xs px-2 py-0.5 rounded-full border bg-accent-amber/10 text-accent-amber border-accent-amber/20">Partial</span>
  return <span className="text-xs px-2 py-0.5 rounded-full border bg-accent-red/10 text-accent-red border-accent-red/20">Needs Work</span>
}

export default function ReportPage() {
  const { reportId } = useParams()
  const { user } = useAuth()
  const { report, loading, error } = useReport(user?.uid, reportId)
  const navigate = useNavigate()

  if (loading) {
    return (
      <Layout title="Report">
        <div className="space-y-4">
          <div className="h-8 w-64 bg-bg-secondary animate-pulse rounded" />
          <div className="h-4 w-40 bg-bg-secondary animate-pulse rounded" />
          <div className="h-32 w-full bg-bg-secondary animate-pulse rounded-lg" />
        </div>
      </Layout>
    )
  }

  if (error || !report) {
    return (
      <Layout title="Report">
        <p className="text-accent-red text-sm">{error || "Report not found."}</p>
      </Layout>
    )
  }

  const pct = report.maxScore > 0 ? report.totalScore / report.maxScore : 0
  const pctDisplay = Math.round(pct * 100)

  const questions = report.questions || []
  const correctCount = questions.filter(q => q.status === "correct").length
  const partialCount = questions.filter(q => q.status === "partial").length
  const incorrectCount = questions.filter(q => q.status === "incorrect").length

  return (
    <Layout title={report.assignmentName} breadcrumb={report.className}>
      {/* Header */}
      <div className="mb-8">
        <div className="flex items-start justify-between mb-2">
          <div>
            <h2 className="text-text-primary text-2xl font-medium">{report.assignmentName}</h2>
            <p className="text-text-muted text-sm mt-1">{report.className}</p>
          </div>
          <div className="text-right">
            <p className="text-text-primary text-3xl font-semibold tabular-nums">
              {report.totalScore}
              <span className="text-text-muted text-xl font-normal"> / {report.maxScore} pts</span>
            </p>
            <div className="flex items-center gap-2 justify-end mt-1">
              <span className="text-text-secondary text-sm font-medium">{pctDisplay}%</span>
              <StatusBadge pct={pct} />
            </div>
          </div>
        </div>
        <div className="w-full h-2 bg-bg-tertiary rounded-full mt-3">
          <div
            className={`h-2 rounded-full ${pct >= 0.8 ? "bg-accent-green" : pct >= 0.5 ? "bg-accent-amber" : "bg-accent-red"}`}
            style={{ width: `${pctDisplay}%` }}
          />
        </div>
        {/* Question stats */}
        {questions.length > 0 && (
          <div className="flex items-center gap-4 mt-3">
            {correctCount > 0 && (
              <span className="flex items-center gap-1.5 text-xs text-accent-green">
                <span className="w-2 h-2 rounded-full bg-accent-green inline-block" />
                {correctCount} correct
              </span>
            )}
            {partialCount > 0 && (
              <span className="flex items-center gap-1.5 text-xs text-accent-amber">
                <span className="w-2 h-2 rounded-full bg-accent-amber inline-block" />
                {partialCount} partial
              </span>
            )}
            {incorrectCount > 0 && (
              <span className="flex items-center gap-1.5 text-xs text-accent-red">
                <span className="w-2 h-2 rounded-full bg-accent-red inline-block" />
                {incorrectCount} incorrect
              </span>
            )}
            <span className="text-xs text-text-muted">{questions.length} questions total</span>
          </div>
        )}
      </div>

      {/* Concepts to Revise */}
      {(report.conceptsToRevise || []).length > 0 && (
        <section className="mb-8">
          <p className="text-text-secondary text-xs uppercase tracking-widest font-medium mb-3">
            Concepts to Revise
          </p>
          <div className="flex flex-wrap gap-2">
            {report.conceptsToRevise.map((c) => (
              <ConceptBadge key={c} concept={c} />
            ))}
          </div>
        </section>
      )}

      {/* Overview */}
      {report.overviewMarkdown && (
        <section className="mb-8">
          <p className="text-text-secondary text-xs uppercase tracking-widest font-medium mb-3">
            Overview Report
          </p>
          <div className="bg-bg-secondary border border-border-subtle rounded-lg p-5 prose-dark">
            <ReactMarkdown>{report.overviewMarkdown}</ReactMarkdown>
          </div>
        </section>
      )}

      {/* Question Breakdown */}
      {questions.length > 0 && (
        <section className="mb-8">
          <p className="text-text-secondary text-xs uppercase tracking-widest font-medium mb-3">
            Question Breakdown
          </p>
          <div className="space-y-2">
            {questions.map((q, i) => (
              <QuestionFeedbackBlock key={i} question={q} />
            ))}
          </div>
        </section>
      )}

      {/* CTA */}
      <div className="border-t border-border-subtle pt-6">
        <button
          onClick={() => navigate(`/quiz?reportId=${report.id}`)}
          className="bg-accent-blue hover:bg-accent-blueHover text-white text-sm px-4 py-2 rounded-lg transition-colors"
        >
          Generate Practice Questions for This Report
        </button>
      </div>
    </Layout>
  )
}
