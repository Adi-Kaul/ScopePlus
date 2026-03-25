import { useState } from "react"
import ReactMarkdown from "react-markdown"
import ConceptBadge from "./ConceptBadge"

const STATUS_STYLES = {
  correct: "bg-accent-green/10 text-accent-green border-accent-green/20",
  partial: "bg-accent-amber/10 text-accent-amber border-accent-amber/20",
  incorrect: "bg-accent-red/10 text-accent-red border-accent-red/20",
}

const STATUS_LABELS = {
  correct: "Correct",
  partial: "Partial Credit",
  incorrect: "Incorrect",
}

export default function QuestionFeedbackBlock({ question }) {
  const [open, setOpen] = useState(false)
  const status = question.status || "incorrect"

  return (
    <div className="border border-border-subtle rounded-lg overflow-hidden">
      {/* Header row */}
      <button
        onClick={() => setOpen((o) => !o)}
        className="w-full flex items-center gap-3 p-4 hover:bg-bg-tertiary transition-colors text-left"
      >
        <span className="text-text-muted text-xs font-mono w-10 shrink-0">
          {question.questionNumber}
        </span>
        <span className="text-text-primary text-sm flex-1 font-medium">
          {question.questionTitle}
        </span>
        <div className="flex items-center gap-2 shrink-0">
          <span
            className={`text-xs px-2 py-0.5 rounded-full border ${STATUS_STYLES[status]}`}
          >
            {STATUS_LABELS[status]}
          </span>
          <span className="text-text-secondary text-xs">
            {question.pointsEarned} / {question.pointsTotal}
          </span>
          <svg
            className={`w-4 h-4 text-text-muted transition-transform ${open ? "rotate-180" : ""}`}
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
          </svg>
        </div>
      </button>

      {/* Expanded content */}
      {open && (
        <div className="border-t border-border-subtle p-4 bg-bg-primary space-y-4">
          <div className="flex items-center gap-2">
            <span className="text-text-secondary text-xs uppercase tracking-widest font-medium">
              Concept
            </span>
            <ConceptBadge concept={question.conceptTag} />
          </div>

          {question.feedbackMarkdown && (
            <div>
              <p className="text-text-secondary text-xs uppercase tracking-widest font-medium mb-2">
                What went wrong
              </p>
              <div className="prose-dark text-sm">
                <ReactMarkdown>{question.feedbackMarkdown}</ReactMarkdown>
              </div>
            </div>
          )}

          {question.howToImprove && (
            <div className="bg-bg-secondary border border-border-subtle rounded-lg p-3">
              <p className="text-text-secondary text-xs uppercase tracking-widest font-medium mb-1.5">
                How to improve
              </p>
              <p className="text-text-primary text-sm">{question.howToImprove}</p>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
