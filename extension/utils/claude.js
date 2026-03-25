const CLAUDE_API_URL = "https://api.anthropic.com/v1/messages";
const CLAUDE_MODEL = "claude-sonnet-4-20250514";

const ANTHROPIC_API_KEY = "";

async function callClaude(systemPrompt, userPrompt, maxTokens = 2000) {
  const response = await fetch(CLAUDE_API_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": ANTHROPIC_API_KEY,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: CLAUDE_MODEL,
      max_tokens: maxTokens,
      system: systemPrompt,
      messages: [{ role: "user", content: userPrompt }],
    }),
  });

  if (!response.ok) {
    const errorBody = await response.text();
    throw new Error(`Claude API error ${response.status}: ${errorBody}`);
  }

  const data = await response.json();
  const text = data.content?.[0]?.text;
  if (!text) throw new Error("Empty response from Claude API");

  return parseJsonResponse(text);
}

function parseJsonResponse(text) {
  const cleaned = text
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  try {
    return JSON.parse(cleaned);
  } catch {
    const match = cleaned.match(/\{[\s\S]*\}/);
    if (match) return JSON.parse(match[0]);
    throw new Error("Failed to parse Claude response as JSON");
  }
}

async function callClaudeWithRetry(systemPrompt, userPrompt, maxTokens = 2000) {
  try {
    return await callClaude(systemPrompt, userPrompt, maxTokens);
  } catch (error) {
    if (error.message.includes("Failed to parse")) {
      const retryPrompt =
        userPrompt +
        "\n\nRespond ONLY with raw JSON, no markdown fences, no explanation.";
      return await callClaude(systemPrompt, retryPrompt, maxTokens);
    }
    throw error;
  }
}

export { callClaudeWithRetry, CLAUDE_MODEL };
