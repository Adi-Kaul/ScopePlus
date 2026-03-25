const FIREBASE_PROJECT_ID = "scopeplus-ae980";
const FIRESTORE_URL = "https://firestore.googleapis.com/v1/projects/" + FIREBASE_PROJECT_ID + "/databases/(default)/documents";

function toFirestoreValue(val) {
  if (val === null || val === undefined) return { nullValue: "NULL_VALUE" };
  if (typeof val === "boolean") return { booleanValue: val };
  if (typeof val === "number") return Number.isInteger(val) ? { integerValue: String(val) } : { doubleValue: val };
  if (typeof val === "string") return { stringValue: val };
  if (Array.isArray(val)) return { arrayValue: { values: val.map(toFirestoreValue) } };
  if (typeof val === "object") {
    var fields = {};
    for (var k in val) if (Object.prototype.hasOwnProperty.call(val, k)) fields[k] = toFirestoreValue(val[k]);
    return { mapValue: { fields: fields } };
  }
  return { nullValue: "NULL_VALUE" };
}

async function firestoreCreate(path, documentId, data, token) {
  var url = FIRESTORE_URL + path + "?documentId=" + encodeURIComponent(documentId);
  var res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": "Bearer " + token,
    },
    body: JSON.stringify({ fields: toFirestoreValue(data).mapValue.fields }),
  });
  if (!res.ok) {
    var err = await res.text();
    throw new Error("Firestore error " + res.status + ": " + err);
  }
}

async function writeReport(uid, report, token) {
  if (!token) throw new Error("Missing auth token");
  await firestoreCreate("/users/" + uid + "/reports", report.id, report, token);
}

async function writePracticeQuestion(uid, question, token) {
  if (!token) throw new Error("Missing auth token");
  await firestoreCreate("/users/" + uid + "/practiceQuestions", question.id, question, token);
}

// ─── Claude API (used for Phase 1: PDF student work extraction) ───

const CLAUDE_API_URL = "https://api.anthropic.com/v1/messages";
const CLAUDE_MODEL = "claude-sonnet-4-20250514";
// Set locally only — never commit real keys (see README / extension options).
const ANTHROPIC_API_KEY = "";

async function callClaude(systemPrompt, userContent, maxTokens) {
  if (!ANTHROPIC_API_KEY || !ANTHROPIC_API_KEY.trim()) {
    throw new Error("Anthropic API key is not configured for the extension background worker.");
  }
  const response = await fetch(CLAUDE_API_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": ANTHROPIC_API_KEY.trim(),
      "anthropic-version": "2023-06-01",
      "anthropic-beta": "pdfs-2024-09-25",
      "anthropic-dangerous-direct-browser-access": "true",
    },
    body: JSON.stringify({
      model: CLAUDE_MODEL,
      max_tokens: maxTokens,
      system: systemPrompt,
      messages: [{ role: "user", content: userContent }],
    }),
  });

  if (!response.ok) {
    const errorBody = await response.text();
    throw new Error("Claude API error " + response.status + ": " + errorBody);
  }

  const data = await response.json();
  const text = data.content && data.content[0] && data.content[0].text;
  if (!text) throw new Error("Empty response from Claude API");
  return parseJsonResponse(text);
}

// ─── Groq API ───

const GROQ_API_URL = "https://api.groq.com/openai/v1/chat/completions";
const GROQ_MODEL = "llama-3.3-70b-versatile";
const GROQ_API_KEY = "";

async function callGroq(systemPrompt, userContent, maxTokens) {
  if (!GROQ_API_KEY || !GROQ_API_KEY.trim()) throw new Error("GROQ_API_KEY is not set");
  const response = await fetch(GROQ_API_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": "Bearer " + GROQ_API_KEY.trim(),
    },
    body: JSON.stringify({
      model: GROQ_MODEL,
      max_tokens: maxTokens,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userContent },
      ],
    }),
  });

  if (!response.ok) {
    const errorBody = await response.text();
    throw new Error("Groq API error " + response.status + ": " + errorBody);
  }

  const data = await response.json();
  const text = data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
  if (!text) throw new Error("Empty response from Groq API");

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
  } catch (_e) {
    const match = cleaned.match(/\{[\s\S]*\}/);
    if (match) return JSON.parse(match[0]);
    throw new Error("Failed to parse Groq response as JSON");
  }
}

async function callGroqWithRetry(systemPrompt, userContent, maxTokens) {
  var attempts = 0;
  var maxAttempts = 3;
  while (true) {
    try {
      return await callGroq(systemPrompt, userContent, maxTokens);
    } catch (error) {
      if (error.message.includes("Failed to parse")) {
        return await callGroq(
          systemPrompt,
          userContent + "\n\nRespond ONLY with raw JSON, no markdown fences, no explanation.",
          maxTokens
        );
      }
      if (error.message.includes("429") && attempts < maxAttempts - 1) {
        attempts++;
        var waitMs = Math.pow(2, attempts) * 2000; // 4s, 8s
        console.warn("[GradeReview] Rate limit hit, retrying in " + (waitMs / 1000) + "s");
        await new Promise(function (resolve) { setTimeout(resolve, waitMs); });
        continue;
      }
      throw error;
    }
  }
}

// ─── Constants ───

const EXTENSION_STORAGE_KEY_TOKEN = "gr_id_token";
const EXTENSION_STORAGE_KEY_UID = "gr_uid";

// ─── Helpers ───

function generateId(size) {
  size = size || 21;
  var chars =
    "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-";
  var id = "";
  var values = crypto.getRandomValues(new Uint8Array(size));
  for (var i = 0; i < size; i++) {
    id += chars[values[i] % chars.length];
  }
  return id;
}

function getStatus(earned, total) {
  if (total === 0) return "correct";
  var ratio = earned / total;
  if (ratio >= 1) return "correct";
  if (ratio > 0) return "partial";
  return "incorrect";
}

// ─── Prompt templates ───

var QUESTION_FEEDBACK_SYSTEM =
  "You are an expert academic tutor. You analyze student work from graded assignments and generate specific, constructive, honest feedback. Be concise but insightful. Always identify the root CONCEPT or TOPIC misunderstood (e.g. 'set cardinality', 'bijections', 'recursion') — NEVER use generic tags like 'Assignment Submission', 'Time Management', 'Unknown', or 'Academic Communication'. The conceptTag must always be a real, specific subject-matter concept.\n\n" +
  "PRIORITY ORDER for determining the conceptTag:\n" +
  "1. TA/rubric feedback text — this is the most reliable source. Read it carefully.\n" +
  "2. Student's submitted work description — use any mathematical notation, code, or reasoning shown.\n" +
  "3. Course name and assignment name — use the academic discipline to anchor the concept domain (e.g. if the course is Discrete Mathematics, the concept MUST be a discrete math topic like 'modular arithmetic', 'combinatorics', 'graph theory', etc.).\n\n" +
  "CRITICAL: Question titles are often creative or whimsical labels that do NOT describe the content (e.g. 'What\\'s your (credit card) Number?' is a discrete math checksum problem — not a security problem). Do NOT use the question title's literal words to infer the subject domain. Always fall back to the course/assignment context to determine the field. If rubric feedback is 'No rubric feedback extracted' and student work is unavailable, use the course name and assignment to infer the most likely concept — never return a generic or unknown tag. Respond only in valid JSON.";

function buildQuestionFeedbackPrompt(q, assignmentName, className, pdfBase64) {
  var textPrompt = (
    "Assignment: " + (assignmentName || "Unknown") + "\n" +
    "Course context: " + (className || "Unknown") + "\n\n" +
    "Question label (this is just a creative name — do NOT use it to infer the topic): " + q.questionTitle + "\n" +
    "Points earned: " + q.pointsEarned + " / " + q.pointsTotal + "\n" +
    "TA/rubric feedback (use this as the primary source for determining the concept): " + q.rubricFeedback + "\n" +
    "Student's submitted work: " + q.studentWork + "\n\n" +
    'Return a JSON object with these exact fields:\n' +
    '{\n' +
    '  "conceptTag": "subject-matter concept only (e.g. set cardinality, function injectivity)",\n' +
    '  "feedbackMarkdown": "2-4 sentences explaining exactly what went wrong and why, referencing the student\'s actual work",\n' +
    '  "howToImprove": "1-2 sentence actionable next step for the student"\n' +
    '}'
  );

  // When the PDF is available, always include it so Claude can see what the student wrote.
  if (pdfBase64) {
    return [
      {
        type: "document",
        source: { type: "base64", media_type: "application/pdf", data: pdfBase64 },
      },
      {
        type: "text",
        text: (
          "The document above is the student's full submission PDF. " +
          "Find their answer to the question described below and reference their specific written work in your feedback.\n\n" +
          textPrompt
        ),
      },
    ];
  }

  return textPrompt;
}

// ─── Student-work extraction (Phase 1) ───

var STUDENT_WORK_EXTRACTION_SYSTEM =
  "You are extracting what a student actually wrote in their assignment submission. Be concise and factual — do NOT evaluate or judge, just describe what they wrote for each question. Respond only in valid JSON.";

function buildStudentWorkExtractionPrompt(questions, pdfBase64) {
  var questionList = questions.map(function (q) {
    return q.questionNumber + ": " + q.questionTitle + " (" + q.pointsEarned + "/" + q.pointsTotal + " pts)";
  }).join("\n");

  var textBlock = (
    "The document is the student's full assignment submission. For each question listed below, " +
    "write a concise 1-3 sentence description of exactly what the student wrote or showed for that question. " +
    "If a question has no visible written work (e.g. only a score with no written content), write null.\n\n" +
    "Questions:\n" + questionList + "\n\n" +
    "Return a JSON object where keys are question numbers (e.g. \"Q6\") and values are the descriptions or null:\n" +
    '{ "Q6": "Student wrote...", "Q11": null, ... }'
  );

  return [
    { type: "document", source: { type: "base64", media_type: "application/pdf", data: pdfBase64 } },
    { type: "text", text: textBlock },
  ];
}

var OVERVIEW_SYSTEM =
  "You are an expert academic tutor generating a concise overview of a student's graded assignment. Skip congratulations, filler, and generic praise. Be direct and to the point.\n\n" +
  "OVERVIEW STRUCTURE: For each mistake or partial-credit question, explain in digestible steps: (1) WHERE the student went wrong, (2) WHY it was wrong, (3) WHAT they should have done. Add spacing and separation — use line breaks between errors, bullet points, numbered lists, or section headers. Do NOT output one dense paragraph. Maximize clarity through formatting.\n\n" +
  "LATEX / MATH NOTATION: Do NOT use raw LaTeX in your output. Use Unicode (², ³, ₓ, ×, ÷) or plain text (e.g. 2 squared, a over b) as it would appear when rendered.\n\n" +
  "The conceptsToRevise array must contain ONLY subject-matter concepts (e.g. 'set cardinality', 'bijections') — NEVER generic tags like 'Assignment Submission' or 'Time Management'. Derive concepts from feedbackMarkdown and howToImprove. Respond only in valid JSON.";

function buildOverviewTextBlock(assignmentName, questionsJson) {
  return (
    "Here is the per-question score breakdown and TA rubric feedback for this assignment (" +
    assignmentName +
    "):\n" +
    JSON.stringify(questionsJson, null, 2) +
    "\n\n" +
    'Return a JSON object with these exact fields:\n' +
    '{\n' +
    '  "overviewMarkdown": "Concise, no-fluff overview. Use spacing and separation: line breaks between errors, bullet points or numbered lists, clear section breaks. Do NOT output one dense paragraph. For each error: (1) WHERE they went wrong, (2) WHY it was wrong, (3) WHAT they should have done. No congratulating or filler. No raw LaTeX — use Unicode (², ³, ×, ÷) or plain text.",\n' +
    '  "conceptsToRevise": ["array of subject-matter concepts only, e.g. set cardinality, function composition"]\n' +
    '}'
  );
}

function buildOverviewPrompt(assignmentName, questionsJson, pdfBase64) {
  var textBlock = buildOverviewTextBlock(assignmentName, questionsJson);
  if (pdfBase64) {
    // Include the actual PDF so Claude can read what the student wrote
    return [
      {
        type: "document",
        source: {
          type: "base64",
          media_type: "application/pdf",
          data: pdfBase64,
        },
      },
      {
        type: "text",
        text: "The document above is the student's actual submission. Read it carefully to understand exactly what they wrote for each question. " + textBlock,
      },
    ];
  }
  return textBlock;
}

var PRACTICE_SYSTEM =
  "You are generating targeted practice questions for a student who struggled with a specific concept on a graded assignment.\n\n" +
  "CRITICAL DOMAIN RULE: You must stay strictly within the academic subject of the course and assignment provided. Do NOT mix subject domains — for example, do not generate a coding/programming question for a Discrete Mathematics course, and do not generate a math proof for a Data Structures course. The question style, notation, and content must match the subject area of the original assignment questions shown below.\n\n" +
  "Your questions must closely mirror the difficulty, format, and subject matter of the original assignment questions — but must be original (never copy verbatim). Stay strictly within the scope of topics the student has already learned. For multiple choice, always provide exactly 4 options (A, B, C, D). For free response, the answer should be concise (1-3 sentences or a short code snippet). Respond only in valid JSON.";

function buildPracticePrompt(type, concept, className, originalQuestions, conceptsInScope, assignmentName) {
  var domainLine = assignmentName
    ? "Course: " + className + " | Assignment: " + assignmentName
    : "Course: " + className;

  var wrongQuestionsBlock = (originalQuestions && originalQuestions.length > 0)
    ? originalQuestions.map(function (q, i) {
        return (
          "Question " + (i + 1) + ": " + (q.questionTitle || "(no title)") + "\n" +
          "Student's submitted work: " + (q.extractedStudentWork || "not available") + "\n" +
          "Grader feedback: " + (q.feedbackMarkdown || "none") + "\n" +
          "How to improve: " + (q.howToImprove || "none") + "\n" +
          "Score: " + q.pointsEarned + "/" + q.pointsTotal
        );
      }).join("\n\n")
    : "No original question details available.";

  var scopeBlock = (conceptsInScope && conceptsInScope.length > 0)
    ? "Allowed topics (only use these; do not introduce anything outside this list):\n" + conceptsInScope.join(", ")
    : "Topic scope: " + concept;

  return (
    domainLine + "\n\n" +
    'Generate one ' + type + ' practice question for a student who got the following question(s) wrong. The new question must test the same concept ("' + concept + '") at the same difficulty level and in the same subject domain as the original — matching the style, notation, and format of a ' + className + ' course.\n\n' +
    "--- ORIGINAL WRONG QUESTION(S) ---\n" +
    wrongQuestionsBlock + "\n\n" +
    "--- SCOPE ---\n" +
    scopeBlock + "\n\n" +
    "Return a JSON object:\n" +
    '{\n' +
    '  "questionText": "...",\n' +
    '  "options": ["A. ...", "B. ...", "C. ...", "D. ..."] or null,\n' +
    '  "correctAnswer": "A" or short answer string,\n' +
    '  "explanation": "1-3 sentence explanation of why the correct answer is right and why the other options (if MC) are wrong"\n' +
    '}'
  );
}

// ─── Auth helpers ───

async function getAuthState() {
  var result = await chrome.storage.local.get([
    EXTENSION_STORAGE_KEY_TOKEN,
    EXTENSION_STORAGE_KEY_UID,
  ]);
  return {
    token: result[EXTENSION_STORAGE_KEY_TOKEN] || null,
    uid: result[EXTENSION_STORAGE_KEY_UID] || null,
  };
}

// ─── Main handlers ───

async function handleGenerateReview(questions, meta, pdfBase64) {
  var auth = await getAuthState();
  if (!auth.uid || !auth.token) throw new Error("Not authenticated");

  // ── Phase 1: extract student work from PDF using Claude (supports PDF documents) ──
  var studentWorkMap = {};
  if (pdfBase64) {
    try {
      var extracted = await callClaude(
        STUDENT_WORK_EXTRACTION_SYSTEM,
        buildStudentWorkExtractionPrompt(questions, pdfBase64),
        1500
      );
      if (extracted && typeof extracted === "object") {
        studentWorkMap = extracted;
        console.log("[GradeReview] Student work extracted for:", Object.keys(studentWorkMap));
      }
    } catch (e) {
      console.warn("[GradeReview] Phase 1 (PDF student work extraction) failed, proceeding without it:", e.message);
    }
  } else {
    console.warn("[GradeReview] No PDF available — student work will be missing from feedback");
  }

  // ── Phase 2: per-question feedback via Groq (text-only) ──
  var processedQuestions = await Promise.all(
    questions.map(async function (q) {
      var studentWork = studentWorkMap[q.questionNumber] || q.studentWork || "Not available";
      var qWithWork = Object.assign({}, q, { studentWork: studentWork });
      var aiResult = await callGroqWithRetry(
        QUESTION_FEEDBACK_SYSTEM,
        buildQuestionFeedbackPrompt(qWithWork, meta.assignmentName, meta.className, null),
        2000
      );

      // Reject vague/useless tags — they mean the AI gave up instead of inferring from context
      var BAD_TAGS = /unknown|not available|cannot be determined|lack of information|insufficient|no (rubric|feedback|work)/i;
      var rawTag = aiResult.conceptTag || "";
      var conceptTag = (rawTag && !BAD_TAGS.test(rawTag)) ? rawTag : (meta.className + " concept");

      return {
        questionNumber: q.questionNumber,
        questionTitle: q.questionTitle,
        pointsEarned: q.pointsEarned,
        pointsTotal: q.pointsTotal,
        status: getStatus(q.pointsEarned, q.pointsTotal),
        conceptTag: conceptTag,
        feedbackMarkdown: aiResult.feedbackMarkdown || "",
        howToImprove: aiResult.howToImprove || "",
        extractedStudentWork: studentWorkMap[q.questionNumber] || q.studentWork || "Not available",
      };
    })
  );

  var overviewResult = await callGroqWithRetry(
    OVERVIEW_SYSTEM,
    buildOverviewTextBlock(meta.assignmentName, processedQuestions),
    3000
  );

  var reportId = generateId();
  var report = {
    id: reportId,
    assignmentName: meta.assignmentName,
    className: meta.className,
    courseCode: meta.courseCode,
    totalScore: meta.totalScore,
    maxScore: meta.maxScore,
    generatedAt: new Date().toISOString(),
    overviewMarkdown: overviewResult.overviewMarkdown || "",
    conceptsToRevise: overviewResult.conceptsToRevise || [],
    questions: processedQuestions,
  };

  await writeReport(auth.uid, report, auth.token);
  return report;
}

async function handleGeneratePractice(params) {
  var auth = await getAuthState();
  if (!auth.uid || !auth.token) throw new Error("Not authenticated");

  var aiResult = await callGroqWithRetry(PRACTICE_SYSTEM, buildPracticePrompt(params.type, params.concept, params.className, params.originalQuestions || [], params.conceptsInScope || [], params.assignmentName || ""), 1500);

  var questionId = generateId();
  var practiceQuestion = {
    id: questionId,
    reportId: params.reportId,
    concept: params.concept,
    className: params.className,
    courseCode: params.courseCode,
    type: params.type,
    questionText: aiResult.questionText || "",
    options: aiResult.options || null,
    correctAnswer: aiResult.correctAnswer || "",
    generatedAt: new Date().toISOString(),
  };

  await writePracticeQuestion(auth.uid, practiceQuestion, auth.token);
  return practiceQuestion;
}

// ─── Message listener ───

chrome.runtime.onMessage.addListener(function (message, _sender, sendResponse) {
  var action = message.action;

  if (action === "GET_AUTH_STATE") {
    getAuthState().then(sendResponse);
    return true;
  }

  if (action === "LOGOUT") {
    chrome.storage.local
      .remove([EXTENSION_STORAGE_KEY_TOKEN, EXTENSION_STORAGE_KEY_UID])
      .then(function () {
        sendResponse({ success: true });
      });
    return true;
  }

  if (action === "GENERATE_REVIEW") {
    handleGenerateReview(message.questions, message.meta, message.pdfBase64 || null)
      .then(function (report) {
        sendResponse({ success: true, report: report });
      })
      .catch(function (error) {
        sendResponse({ success: false, error: error.message });
      });
    return true;
  }

  if (action === "GENERATE_PRACTICE") {
    handleGeneratePractice(message)
      .then(function (question) {
        sendResponse({ success: true, question: question });
      })
      .catch(function (error) {
        sendResponse({ success: false, error: error.message });
      });
    return true;
  }

  return false;
});
