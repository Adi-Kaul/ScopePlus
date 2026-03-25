import { useState } from "react"

export default function PracticeQuestion({ question }) {
  const [revealed, setRevealed] = useState(false)

  if (question.type === "multiple_choice") {
    return (
      <div className="space-y-3">
        <p className="text-text-primary text-sm leading-relaxed">{question.questionText}</p>

        <div className="space-y-2 mt-4">
          {(question.options || []).map((opt, i) => {
            const letter = ["A", "B", "C", "D"][i]
            const isAnswer = revealed && letter === question.correctAnswer

            const style = isAnswer
              ? "border-accent-green/40 bg-accent-green/10 text-accent-green"
              : "border-border-default text-text-secondary"

            return (
              <div
                key={letter}
                className={`w-full text-left px-4 py-2.5 rounded-lg border text-sm ${style}`}
              >
                <span className="font-mono text-xs mr-3">{letter}.</span>
                {opt.replace(/^[A-D]\.\s*/, "")}
              </div>
            )
          })}
        </div>

        {!revealed && (
          <button
            onClick={() => setRevealed(true)}
            className="mt-2 bg-accent-blue hover:bg-accent-blueHover text-white text-sm px-4 py-2 rounded-lg transition-colors"
          >
            Reveal Answer
          </button>
        )}

        {revealed && question.explanation && (
          <div className="bg-bg-secondary border border-border-subtle rounded-lg p-3 mt-2">
            <p className="text-text-secondary text-xs uppercase tracking-widest font-medium mb-1.5">
              Explanation
            </p>
            <p className="text-text-primary text-sm">{question.explanation}</p>
          </div>
        )}
      </div>
    )
  }

  // Free response
  return (
    <div className="space-y-3">
      <p className="text-text-primary text-sm leading-relaxed">{question.questionText}</p>
      <textarea
        className="w-full bg-bg-secondary border border-border-default rounded-lg p-3 text-text-primary text-sm font-mono resize-none focus:outline-none focus:border-border-strong transition-colors"
        rows={5}
        placeholder="Write your answer here..."
      />
      {!revealed && (
        <button
          onClick={() => setRevealed(true)}
          className="bg-accent-blue hover:bg-accent-blueHover text-white text-sm px-4 py-2 rounded-lg transition-colors"
        >
          Reveal Answer
        </button>
      )}
      {revealed && (
        <div className="bg-bg-secondary border border-accent-green/20 rounded-lg p-3">
          <p className="text-text-secondary text-xs uppercase tracking-widest font-medium mb-1.5">
            Sample Answer
          </p>
          <p className="text-text-primary text-sm">{question.correctAnswer}</p>
        </div>
      )}
    </div>
  )
}
