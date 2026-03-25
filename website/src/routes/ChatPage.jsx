import { useState, useRef, useEffect } from "react"
import Layout from "../components/Layout"

const XAI_API_URL = "https://api.x.ai/v1/chat/completions"
const GROK_MODEL = "grok-3"

const ACADEMIC_SYSTEM =
  "You are a helpful academic tutor. You MUST limit the conversation to academic topics only: homework help, study strategies, explanations of concepts in math, science, programming, or other coursework. If the user asks about something non-academic (personal life, general knowledge, etc.), politely redirect: 'I'm here to help with your coursework. What subject or concept would you like help with?' Keep responses concise and educational."

async function sendToGrok(messages, apiKey) {
  const res = await fetch(XAI_API_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: GROK_MODEL,
      messages: [{ role: "system", content: ACADEMIC_SYSTEM }, ...messages],
      max_tokens: 1024,
      temperature: 0.7,
    }),
  })
  if (!res.ok) {
    const err = await res.text()
    throw new Error(err.slice(0, 200))
  }
  const data = await res.json()
  return data.choices?.[0]?.message?.content || ""
}

export default function ChatPage() {
  const [messages, setMessages] = useState([])
  const [input, setInput] = useState("")
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)
  const bottomRef = useRef(null)

  const apiKey = import.meta.env.VITE_XAI_API_KEY

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" })
  }, [messages])

  async function handleSubmit(e) {
    e.preventDefault()
    if (!input.trim() || loading) return
    if (!apiKey) {
      setError("Grok API key not configured. Set VITE_XAI_API_KEY in your .env.")
      return
    }

    const userMsg = input.trim()
    setInput("")
    setMessages((m) => [...m, { role: "user", content: userMsg }])
    setLoading(true)
    setError(null)

    try {
      const chatHistory = [...messages, { role: "user", content: userMsg }]
      const reply = await sendToGrok(chatHistory, apiKey)
      setMessages((m) => [...m, { role: "assistant", content: reply }])
    } catch (err) {
      setError(err.message)
      setMessages((m) => m.slice(0, -1))
    } finally {
      setLoading(false)
    }
  }

  return (
    <Layout title="AI Tutor">
      <div className="flex flex-col h-[calc(100vh-12rem)]">
        <div className="flex-1 overflow-y-auto space-y-6 pb-4">
          {messages.length === 0 && (
            <p className="text-text-muted text-base">
              Ask me anything about your coursework. I'll help explain concepts, study strategies, or homework.
            </p>
          )}
          {messages.map((msg, i) => (
            <div
              key={i}
              className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}
            >
              <div
                className={`max-w-[85%] rounded-xl px-4 py-3 ${
                  msg.role === "user"
                    ? "bg-accent-blue text-white"
                    : "bg-bg-secondary border border-border-subtle text-text-primary"
                }`}
              >
                <p className="text-base whitespace-pre-wrap">{msg.content}</p>
              </div>
            </div>
          ))}
          {loading && (
            <div className="flex justify-start">
              <div className="bg-bg-secondary border border-border-subtle rounded-xl px-4 py-3">
                <span className="text-text-muted text-base animate-pulse">Thinking…</span>
              </div>
            </div>
          )}
          <div ref={bottomRef} />
        </div>

        {error && (
          <p className="text-accent-red text-sm mb-3">{error}</p>
        )}

        <form onSubmit={handleSubmit} className="mt-auto pt-4">
          <div className="flex gap-3">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about your coursework…"
              disabled={loading}
              className="flex-1 bg-bg-secondary border border-border-subtle rounded-xl px-4 py-3 text-base text-text-primary placeholder-text-muted focus:outline-none focus:border-border-default disabled:opacity-50"
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              className="bg-accent-blue hover:bg-accent-blueHover disabled:opacity-50 disabled:cursor-not-allowed text-white font-medium px-6 py-3 rounded-xl transition-colors"
            >
              Send
            </button>
          </div>
        </form>
      </div>
    </Layout>
  )
}
