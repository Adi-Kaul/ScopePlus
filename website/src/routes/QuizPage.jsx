import { useState, useMemo, useEffect } from "react"
import { useSearchParams, useNavigate } from "react-router-dom"
import { format } from "date-fns"
import { useAuth } from "../hooks/useAuth"
import { useReports } from "../hooks/useReports"
import { useReport } from "../hooks/useReports"
import { generatePracticeQuestion } from "../lib/claude"
import Layout from "../components/Layout"
import PracticeQuestion from "../components/PracticeQuestion"
import ConceptBadge from "../components/ConceptBadge"

function ConceptPanel({ concepts, selected, onSelect, questionCounts }) {
  return (
    <div className="space-y-2">
      <p className="text-text-secondary text-xs uppercase tracking-widest font-medium mb-4">
        Concepts
      </p>
      {concepts.map((c) => (
        <button
          key={c}
          onClick={() => onSelect(c)}
          className={`w-full text-left flex items-center justify-between px-4 py-3 rounded-lg text-base transition-all ${
            selected === c
              ? "bg-bg-tertiary text-text-primary"
              : "text-text-secondary hover:bg-bg-tertiary hover:text-text-primary"
          }`}
        >
          <span className="truncate">{c}</span>
          {questionCounts[c] > 0 && (
            <span className="text-text-muted text-sm ml-2 shrink-0">{questionCounts[c]}</span>
          )}
        </button>
      ))}
    </div>
  )
}

const QUESTION_COUNTS = [1, 2, 3, 5, 10]

function QuizContent({ selectedConcept, className, report }) {
  const [type, setType] = useState("multiple_choice")
  const [questionCount, setQuestionCount] = useState(1)
  const [generating, setGenerating] = useState(false)
  const [genError, setGenError] = useState(null)
  const [questions, setQuestions] = useState([])
  const [subjectLabel, setSubjectLabel] = useState(className || "")

  useEffect(() => {
    if (className && !subjectLabel) setSubjectLabel(className)
  }, [className])

  useEffect(() => {
    setQuestions([])
    setGenError(null)
  }, [selectedConcept, type])

  async function handleGenerate() {
    setGenerating(true)
    setGenError(null)
    setQuestions([])
    try {
      const originalQuestions = (report?.questions || []).filter(
        (q) => q.conceptTag === selectedConcept && q.status !== "correct"
      )
      const conceptsInScope = [...new Set((report?.questions || []).map((q) => q.conceptTag).filter(Boolean))]
      const count = Math.min(questionCount, 10)

      const results = []
      for (let i = 0; i < count; i++) {
        const result = await generatePracticeQuestion({
          concept: selectedConcept,
          className: subjectLabel.trim() || className || "",
          assignmentName: report?.assignmentName || "",
          type,
          originalQuestions,
          conceptsInScope,
        })
        results.push({ ...result, id: Date.now() + i, type, concept: selectedConcept })
      }
      setQuestions(results)
    } catch (err) {
      setGenError(err.message)
    } finally {
      setGenerating(false)
    }
  }

  if (!selectedConcept) {
    return (
      <div className="flex-1 flex items-center justify-center py-12">
        <p className="text-text-muted text-base">Select a concept to start practicing.</p>
      </div>
    )
  }

  return (
    <div className="flex-1 space-y-6">
      <div className="flex items-center">
        <ConceptBadge concept={selectedConcept} />
      </div>

      <div>
        <label className="block text-text-muted text-xs uppercase tracking-widest font-medium mb-2">
          Class / Subject
        </label>
        <input
          type="text"
          value={subjectLabel}
          onChange={(e) => setSubjectLabel(e.target.value)}
          placeholder="e.g. CS 2050 – Discrete Mathematics"
          className="w-full bg-bg-tertiary border border-border-subtle rounded-lg px-4 py-3 text-base text-text-primary placeholder-text-muted focus:outline-none focus:border-border-default"
        />
        <p className="text-text-muted text-sm mt-2">
          Make this specific if questions come out wrong — e.g. add "– Discrete Math" or "– Data Structures".
        </p>
      </div>

      <div className="flex flex-wrap gap-4">
        <div>
          <label className="block text-text-muted text-xs uppercase tracking-widest font-medium mb-2">
            Question type
          </label>
          <div className="flex bg-bg-tertiary rounded-lg p-1">
            <button
              onClick={() => setType("multiple_choice")}
              className={`text-sm px-4 py-2 rounded-md transition-all ${
                type === "multiple_choice"
                  ? "bg-bg-elevated text-text-primary"
                  : "text-text-secondary hover:text-text-primary"
              }`}
            >
              Multiple Choice
            </button>
            <button
              onClick={() => setType("free_response")}
              className={`text-sm px-4 py-2 rounded-md transition-all ${
                type === "free_response"
                  ? "bg-bg-elevated text-text-primary"
                  : "text-text-secondary hover:text-text-primary"
              }`}
            >
              Free Response
            </button>
          </div>
        </div>

        <div>
          <label className="block text-text-muted text-xs uppercase tracking-widest font-medium mb-2">
            Number of questions
          </label>
          <select
            value={questionCount}
            onChange={(e) => setQuestionCount(Number(e.target.value))}
            className="bg-bg-tertiary border border-border-subtle rounded-lg px-4 py-2 text-base text-text-primary focus:outline-none focus:border-border-default"
          >
            {QUESTION_COUNTS.map((n) => (
              <option key={n} value={n}>{n}</option>
            ))}
          </select>
        </div>
      </div>

      {genError && <p className="text-accent-red text-base">{genError}</p>}
      <button
        onClick={handleGenerate}
        disabled={generating || !subjectLabel.trim()}
        className="bg-accent-blue hover:bg-accent-blueHover disabled:opacity-50 disabled:cursor-not-allowed text-white text-base font-medium px-6 py-3 rounded-lg transition-colors"
      >
        {generating ? "Generating…" : questions.length ? "Generate New" : "Generate Question" + (questionCount > 1 ? "s" : "")}
      </button>

      {questions.length > 0 && (
        <div className="space-y-6 pt-4">
          {questions.map((q, i) => (
            <div key={q.id} className="bg-bg-secondary border border-border-subtle rounded-xl p-6">
              <p className="text-text-muted text-xs uppercase tracking-widest font-medium mb-4">
                Question {i + 1} of {questions.length}
              </p>
              <PracticeQuestion question={q} />
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function scoreColor(pct) {
  if (pct >= 0.8) return "bg-accent-green"
  if (pct >= 0.5) return "bg-accent-amber"
  return "bg-accent-red"
}

function ReportPicker({ reports, loading }) {
  const navigate = useNavigate()

  if (loading) {
    return (
      <div className="space-y-4">
        {[...Array(3)].map((_, i) => (
          <div key={i} className="h-24 bg-bg-secondary animate-pulse rounded-lg border border-border-subtle" />
        ))}
      </div>
    )
  }

  if (reports.length === 0) {
    return (
      <div className="text-center py-20">
        <p className="text-accent-purple text-2xl mb-3">✎</p>
        <h2 className="text-text-primary text-lg font-medium mb-2">No reports yet</h2>
        <p className="text-text-muted text-base max-w-sm mx-auto">
          Open a graded Gradescope assignment and click &ldquo;Generate Review&rdquo; to create your first report.
        </p>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <p className="text-text-secondary text-xs uppercase tracking-widest font-medium mb-4">
        Select an assignment to practice
      </p>
      <div className="space-y-4">
        {reports.map((r) => {
          const pct = r.maxScore > 0 ? r.totalScore / r.maxScore : 0
          const pctDisplay = Math.round(pct * 100)
          let dateStr = ""
          try {
            const ts = r.generatedAt?.toDate?.() || new Date(r.generatedAt)
            dateStr = format(ts, "MMM d")
          } catch {}
          const conceptCount = (r.conceptsToRevise || []).length

          return (
            <button
              key={r.id}
              onClick={() => navigate(`/quiz?reportId=${r.id}`)}
              className="w-full text-left bg-bg-secondary border border-border-subtle rounded-xl p-5 hover:border-border-default transition-all group"
            >
              <div className="flex items-center justify-between gap-4">
                <div className="flex-1 min-w-0">
                  <p className="text-text-primary text-base font-medium truncate group-hover:text-white transition-colors">
                    {r.assignmentName}
                  </p>
                  <p className="text-text-muted text-sm mt-2">{r.className}{dateStr ? ` · ${dateStr}` : ""}</p>
                </div>
                <div className="flex items-center gap-4 shrink-0 ml-4">
                  {conceptCount > 0 && (
                    <span className="text-text-muted text-xs">{conceptCount} concept{conceptCount !== 1 ? "s" : ""}</span>
                  )}
                  <div className="text-right">
                    <p className="text-text-secondary text-sm font-medium">{r.totalScore} / {r.maxScore} pts</p>
                    <div className="w-16 h-1 bg-bg-tertiary rounded-full mt-1">
                      <div className={`h-1 rounded-full ${scoreColor(pct)}`} style={{ width: `${pctDisplay}%` }} />
                    </div>
                  </div>
                </div>
              </div>
            </button>
          )
        })}
      </div>
    </div>
  )
}

export default function QuizPage() {
  const [searchParams] = useSearchParams()
  const reportId = searchParams.get("reportId")
  const courseCode = searchParams.get("courseCode")

  const { user } = useAuth()
  const { report } = useReport(user?.uid, reportId)
  const { reports: allReports, loading: reportsLoading } = useReports(user?.uid, 200)

  const [selectedConcept, setSelectedConcept] = useState(null)

  // Derive concepts from current context
  const concepts = useMemo(() => {
    let conceptList = []
    if (reportId && report) {
      conceptList = report.conceptsToRevise || []
      const qConcepts = (report.questions || []).map((q) => q.conceptTag).filter(Boolean)
      conceptList = [...new Set([...conceptList, ...qConcepts])]
    } else if (courseCode) {
      const classReports = allReports.filter((r) => r.courseCode === courseCode)
      for (const r of classReports) {
        conceptList.push(...(r.conceptsToRevise || []))
        for (const q of r.questions || []) {
          if (q.conceptTag) conceptList.push(q.conceptTag)
        }
      }
      conceptList = [...new Set(conceptList)]
    }
    return conceptList
  }, [reportId, courseCode, report, allReports])

  // Auto-select first concept when list becomes available
  useEffect(() => {
    if (concepts.length > 0 && !selectedConcept) {
      setSelectedConcept(concepts[0])
    }
  }, [concepts, selectedConcept])

  const className = report?.className || allReports.find((r) => r.courseCode === courseCode)?.className || ""

  // No context yet — show the report picker
  if (!reportId && !courseCode) {
    return (
      <Layout title="Practice" breadcrumb="Quiz">
        <ReportPicker reports={allReports} loading={reportsLoading} />
      </Layout>
    )
  }

  const title = reportId
    ? `Practice — ${report?.assignmentName || "…"}`
    : `Practice — ${className}`

  return (
    <Layout title={title} breadcrumb="Quiz">
      {concepts.length === 0 ? (
        <div className="text-center py-20">
          <p className="text-accent-purple text-2xl mb-3">✎</p>
          <h2 className="text-text-primary text-base font-medium mb-2">No concepts found</h2>
          <p className="text-text-muted text-sm max-w-sm mx-auto">
            {reportId
              ? "This report doesn't have any concepts to practice yet."
              : "No concepts found for this class."}
          </p>
        </div>
      ) : (
        <div className="flex gap-12">
          {/* Left panel */}
          <div className="w-[240px] shrink-0">
            <ConceptPanel
              concepts={concepts}
              selected={selectedConcept}
              onSelect={setSelectedConcept}
              questionCounts={{}}
            />
          </div>

          {/* Right panel */}
          <div className="flex-1 min-w-0">
            <QuizContent
              selectedConcept={selectedConcept}
              className={className}
              report={report}
            />
          </div>
        </div>
      )}
    </Layout>
  )
}
