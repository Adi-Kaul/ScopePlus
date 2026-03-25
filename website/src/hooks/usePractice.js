import { useState, useEffect } from "react"
import {
  collection,
  query,
  where,
  onSnapshot,
  addDoc,
  serverTimestamp,
} from "firebase/firestore"
import { db } from "../firebase"
import { nanoid } from "nanoid"
import { generatePracticeQuestion } from "../lib/claude"

export function usePracticeQuestions(uid, { reportId, courseCode } = {}) {
  const [questions, setQuestions] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)

  useEffect(() => {
    if (!uid || (!reportId && !courseCode)) {
      setLoading(false)
      return
    }

    const col = collection(db, "users", uid, "practiceQuestions")
    let q

    if (reportId) {
      q = query(col, where("reportId", "==", reportId))
    } else {
      q = query(col, where("courseCode", "==", courseCode))
    }

    const unsub = onSnapshot(
      q,
      (snap) => {
        const docs = snap.docs.map((d) => ({ ...d.data(), id: d.id }))
        docs.sort((a, b) => {
          const ta = a.generatedAt?.toMillis?.() ?? new Date(a.generatedAt).getTime()
          const tb = b.generatedAt?.toMillis?.() ?? new Date(b.generatedAt).getTime()
          return tb - ta
        })
        setQuestions(docs)
        setLoading(false)
      },
      (err) => {
        console.error("usePracticeQuestions error:", err)
        setError("Failed to load practice questions.")
        setLoading(false)
      }
    )

    return unsub
  }, [uid, reportId, courseCode])

  async function generateAndSave({ concept, className, courseCode: cc, reportId: rid, type }) {
    try {
      const result = await generatePracticeQuestion({ concept, className, type })
      const id = nanoid()
      const docData = {
        id,
        reportId: rid || null,
        concept,
        className,
        courseCode: cc,
        type,
        questionText: result.questionText,
        options: result.options || null,
        correctAnswer: result.correctAnswer,
        generatedAt: serverTimestamp(),
      }
      await addDoc(collection(db, "users", uid, "practiceQuestions"), docData)
      return docData
    } catch (err) {
      console.error("generateAndSave error:", err)
      throw err  // preserve the real error message for the UI
    }
  }

  return { questions, loading, error, generateAndSave }
}
