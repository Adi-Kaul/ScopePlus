import { useState, useEffect } from "react"
import {
  collection,
  query,
  orderBy,
  limit,
  onSnapshot,
  doc,
  getDoc,
} from "firebase/firestore"
import { db } from "../firebase"

export function useReports(uid, maxLimit = 20) {
  const [reports, setReports] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)

  useEffect(() => {
    if (!uid) {
      setReports([])
      setLoading(false)
      return
    }

    const q = query(
      collection(db, "users", uid, "reports"),
      orderBy("generatedAt", "desc"),
      limit(maxLimit)
    )

    const unsub = onSnapshot(
      q,
      (snap) => {
        setReports(snap.docs.map((d) => ({ ...d.data(), id: d.id })))
        setLoading(false)
      },
      (err) => {
        console.error("useReports error:", err)
        setError("Failed to load reports.")
        setLoading(false)
      }
    )

    return unsub
  }, [uid, maxLimit])

  return { reports, loading, error }
}

export function useReport(uid, reportId) {
  const [report, setReport] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)

  useEffect(() => {
    if (!uid || !reportId) {
      setLoading(false)
      return
    }

    const fetch = async () => {
      try {
        const snap = await getDoc(doc(db, "users", uid, "reports", reportId))
        if (snap.exists()) {
          setReport({ ...snap.data(), id: snap.id })
        } else {
          setError("Report not found.")
        }
      } catch (err) {
        console.error("useReport error:", err)
        setError("Failed to load report.")
      } finally {
        setLoading(false)
      }
    }

    fetch()
  }, [uid, reportId])

  return { report, loading, error }
}
