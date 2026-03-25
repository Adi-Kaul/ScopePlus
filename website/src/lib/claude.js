const GROQ_API_URL = "https://api.groq.com/openai/v1/chat/completions"
const GROQ_MODEL = "llama-3.3-70b-versatile"

async function callGroq(systemPrompt, userPrompt, maxTokens) {
  const apiKey = import.meta.env.VITE_GROQ_API_KEY
  if (!apiKey) throw new Error("Groq API key not configured — set VITE_GROQ_API_KEY in .env")

  const controller = new AbortController()
  const timeoutId = setTimeout(() => controller.abort(), 30000)

  let response
  try {
    response = await fetch(GROQ_API_URL, {
      method: "POST",
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: GROQ_MODEL,
        max_tokens: maxTokens,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
        ],
      }),
    })
  } catch (err) {
    if (err.name === "AbortError") throw new Error("Groq API timed out after 30s")
    throw err
  } finally {
    clearTimeout(timeoutId)
  }

  if (!response.ok) {
    const err = await response.text()
    throw new Error(`Groq API error ${response.status}: ${err.slice(0, 200)}`)
  }

  const data = await response.json()
  const text = data.choices?.[0]?.message?.content
  if (!text) throw new Error("Empty response from Groq API")
  return text
}

function parseJSON(raw) {
  const cleaned = raw
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/```\s*$/i, "")
    .trim()
  return JSON.parse(cleaned)
}

export async function generatePracticeQuestion({ concept, className, assignmentName = "", type, originalQuestions = [], conceptsInScope = [] }) {
  const domainLine = assignmentName
    ? `Course: ${className} | Assignment: ${assignmentName}`
    : `Course: ${className}`

  const systemPrompt = `You are generating targeted practice questions for a student who struggled with a specific concept on a graded assignment.

CRITICAL DOMAIN RULE: You must stay strictly within the academic subject of the course and assignment provided. Do NOT mix subject domains — for example, do not generate a coding/programming question for a Discrete Mathematics course, and do not generate a math proof for a Data Structures course. The question style, notation, and content must match the subject area of the original assignment questions shown below.

Your questions must closely mirror the difficulty, format, and subject matter of the original assignment questions — but must be original (never copy verbatim). Stay strictly within the scope of topics the student has already learned. For multiple choice, always provide exactly 4 options (A, B, C, D). For free response, the answer should be concise (1-3 sentences or a short code snippet). Respond only in valid JSON.`

  const wrongQuestionsBlock = originalQuestions.length > 0
    ? originalQuestions.map((q, i) =>
        `Question ${i + 1}: ${q.questionTitle || "(no title)"}
Student's submitted work: ${q.extractedStudentWork || "not available"}
Grader feedback: ${q.feedbackMarkdown || "none"}
How to improve: ${q.howToImprove || "none"}
Score: ${q.pointsEarned}/${q.pointsTotal}`
      ).join("\n\n")
    : "No original question details available."

  const scopeBlock = conceptsInScope.length > 0
    ? `Allowed topics (only use these; do not introduce anything outside this list):\n${conceptsInScope.join(", ")}`
    : `Topic scope: ${concept}`

  const userPrompt = `${domainLine}

Generate one ${type} practice question for a student who got the following question(s) wrong. The new question must test the same concept ("${concept}") at the same difficulty level and in the same subject domain as the original — matching the style, notation, and format of a ${className} course.

--- ORIGINAL WRONG QUESTION(S) ---
${wrongQuestionsBlock}

--- SCOPE ---
${scopeBlock}

Return a JSON object:
{
  "questionText": "...",
  "options": ["A. ...", "B. ...", "C. ...", "D. ..."] or null,
  "correctAnswer": "A" or short answer string,
  "explanation": "1-3 sentence explanation of why the correct answer is right and why the other options (if MC) are wrong"
}`

  let raw
  try {
    raw = await callGroq(systemPrompt, userPrompt, 1500)
  } catch (err) {
    throw new Error(`Groq API failed: ${err.message}`)
  }
  try {
    return parseJSON(raw)
  } catch {
    try {
      raw = await callGroq(
        systemPrompt,
        userPrompt + "\nRespond ONLY with raw JSON, no markdown fences, no explanation.",
        1500
      )
      return parseJSON(raw)
    } catch (err2) {
      throw new Error(`Failed to parse Groq response: ${err2.message}`)
    }
  }
}
