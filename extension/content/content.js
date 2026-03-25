const FIREBASE_MESSAGE_CHANNEL = "GRADEREVIEW_AUTH";
const EXTENSION_STORAGE_KEY_TOKEN = "gr_id_token";
const EXTENSION_STORAGE_KEY_UID = "gr_uid";
const WEBSITE_URL = "https://gradescope-scraper.vercel.app";

let currentReport = null;

// ─── Auth bridge: listen for token from the website ───
window.addEventListener("message", (event) => {
  if (event.source !== window) return;
  if (event.data?.type !== FIREBASE_MESSAGE_CHANNEL) return;

  const { token, uid } = event.data;
  if (token && uid) {
    chrome.storage.local.set({
      [EXTENSION_STORAGE_KEY_TOKEN]: token,
      [EXTENSION_STORAGE_KEY_UID]: uid,
    });
  }
});

// ─── DOM parsing (inlined to avoid module import in content scripts) ───

function parseAssignmentMeta() {
  const assignmentNameEl =
    document.querySelector(".js-assignmentTitle") ||
    document.querySelector('[data-react-class="AssignmentTitle"]') ||
    document.querySelector("h1");
  const assignmentName = assignmentNameEl
    ? assignmentNameEl.textContent.trim()
    : "Unknown Assignment";

  // Try class-based selectors first
  const courseNameSelectors = [
    ".courseHeader--name",
    ".courseHeader--title",
    ".courseHeader--courseName",
    ".courseHeader--courseNumber",
    ".sidebar--courseTitle",
    ".sidebar--courseName",
    ".pageHeader--courseName",
    '[class*="courseHeader"] [class*="name"]',
    '[class*="courseHeader"] [class*="title"]',
    '[class*="sidebar"] [class*="courseName"]',
    '[class*="sidebar"] [class*="courseTitle"]',
  ];
  let className = "";
  for (const sel of courseNameSelectors) {
    const el = document.querySelector(sel);
    if (el && el.textContent.trim()) {
      className = el.textContent.trim();
      break;
    }
  }
  // Fall back to breadcrumb: an <a href="/courses/N"> link that isn't just "Courses"
  if (!className) {
    const courseLinks = document.querySelectorAll('a[href^="/courses/"]');
    for (const link of courseLinks) {
      const text = link.textContent.trim();
      // Skip generic "Courses" nav item and links that also contain "/assignments/"
      if (text && text.toLowerCase() !== "courses" && text.length < 80 && !link.href.includes("/assignments/")) {
        className = text;
        break;
      }
    }
  }
  // Last resort: parse document.title — Gradescope formats it as
  // "Assignment – Course | Gradescope" or "Assignment | Course | Gradescope"
  if (!className) {
    const t = document.title || "";
    const pipeMatch = t.match(/\|\s*([^|]+?)\s*\|\s*Gradescope/i);
    const dashMatch = t.match(/[—–-]\s*([^|]+?)\s*\|/);
    const candidate = (pipeMatch && pipeMatch[1].trim()) || (dashMatch && dashMatch[1].trim()) || "";
    if (candidate && candidate.toLowerCase() !== "gradescope") {
      className = candidate;
    }
  }
  if (!className) className = "Unknown Course";

  const courseCode = className.toLowerCase().replace(/\s+/g, "");

  let totalScore = 0;
  let maxScore = 0;

  // Highest priority: find the "Total Points" section that appears before the question list
  const totalCandidates = document.querySelectorAll(
    '[class*="submissionStatus"], [class*="submissionOutline"], [class*="pageHeader"], [class*="sidebar"], .submissionOutline, [class*="totalScore"], [class*="score"]'
  );
  for (const el of totalCandidates) {
    const text = (el.textContent || "").trim();
    if (!/total\s*points/i.test(text)) continue;
    const scoreMatch = text.match(/([\d.]+)\s*\/\s*([\d.]+)\s*pts?/);
    if (scoreMatch) {
      const earned = parseFloat(scoreMatch[1]);
      const max = parseFloat(scoreMatch[2]);
      if (max > 0 && max <= 1000) {
        totalScore = earned;
        maxScore = max;
        break;
      }
    }
  }

  if (maxScore === 0) {
    const scoreEl =
      document.querySelector(".submissionStatus--score") ||
      document.querySelector('[class*="totalScore"]') ||
      document.querySelector(".js-totalScore");
    if (scoreEl) {
      const scoreText = scoreEl.textContent.trim();
      const scoreMatch = scoreText.match(/([\d.]+)\s*\/\s*([\d.]+)/);
      if (scoreMatch) {
        totalScore = parseFloat(scoreMatch[1]);
        maxScore = parseFloat(scoreMatch[2]);
      }
    }
  }

  if (maxScore === 0) {
    // Fallback: sum all top-level question scores from the outline/rubric list.
    // This is more accurate than picking the single "largest" element, which can
    // accidentally grab a sub-question score instead of the assignment total.
    const questionEls = document.querySelectorAll(
      '.submissionOutline--question, [class*="questionItem"], [class*="question-item"]'
    );
    let sumEarned = 0, sumMax = 0;
    for (const el of questionEls) {
      const m = el.textContent.match(/([\d.]+)\s*\/\s*([\d.]+)/);
      if (m) {
        sumEarned += parseFloat(m[1]);
        sumMax += parseFloat(m[2]);
      }
    }
    if (sumMax > 0) {
      totalScore = sumEarned;
      maxScore = sumMax;
    } else {
      // Last resort: pick the largest max seen in any score element,
      // but only if it is STRICTLY larger than any individual question max
      // (i.e., it is likely to be the total, not a sub-question).
      const allScoreEls = document.querySelectorAll('[class*="score"], [class*="Score"]');
      const seen = [];
      for (const el of allScoreEls) {
        const m = el.textContent.match(/([\d.]+)\s*\/\s*([\d.]+)/);
        if (m) seen.push({ earned: parseFloat(m[1]), max: parseFloat(m[2]) });
      }
      if (seen.length > 0) {
        seen.sort((a, b) => b.max - a.max);
        // Only use the largest if it is bigger than the second-largest (avoids picking
        // a question score when all questions have similar totals).
        if (seen.length === 1 || seen[0].max > seen[1].max) {
          totalScore = seen[0].earned;
          maxScore = seen[0].max;
        }
      }
    }
  }

  return { assignmentName, className, courseCode, totalScore, maxScore };
}

async function scrollQuestionListIntoView() {
  const outline = document.querySelector(".questionOutline, [class*='questionOutline'], .submissionOutline, [class*='submissionOutline']");
  if (!outline) return;
  let scrollable = outline;
  for (let p = outline.parentElement; p && p !== document.body; p = p.parentElement) {
    const style = window.getComputedStyle(p);
    const overflow = (style.overflow || "") + (style.overflowY || "");
    if ((/scroll|auto/.test(overflow) && p.scrollHeight > p.clientHeight) || p.clientHeight < outline.scrollHeight) {
      scrollable = p;
      break;
    }
  }
  const maxScroll = scrollable.scrollHeight - scrollable.clientHeight;
  if (maxScroll <= 0) return;
  scrollable.scrollTop = maxScroll;
  await new Promise((r) => setTimeout(r, 450));
  if (scrollable.scrollHeight > scrollable.clientHeight) {
    scrollable.scrollTop = scrollable.scrollHeight;
    await new Promise((r) => setTimeout(r, 350));
  }
  scrollable.scrollTop = 0;
  await new Promise((r) => setTimeout(r, 250));
}

function parseQuestions() {
  const meta = parseAssignmentMeta();
  let questions = parseQuestionsFromOutlineList();
  const fromOutline = questions.length > 0;
  if (!fromOutline) {
    questions = parseQuestionsFromPageText();
  }
  if (questions.length === 0) {
    questions = parseQuestionsFromFullPage();
  }
  if (questions.length === 0) {
    questions = parseQuestionsFromDOM();
  }
  if (questions.length === 0) {
    questions = parseQuestionsFromScoreElements();
  }
  if (!fromOutline && questions.length > 0) {
    questions = dedupeAndRenumberByPosition(questions);
  }
  return filterOutTotalScore(questions, meta);
}

function dedupeAndRenumberByPosition(questions) {
  if (questions.length === 0) return [];
  const seen = new Map();
  const order = [];
  for (const q of questions) {
    const key = ((q.questionTitle || "").trim().toLowerCase() + "|" + q.pointsEarned + "/" + q.pointsTotal);
    if (seen.has(key)) continue;
    seen.set(key, q);
    order.push(key);
  }
  return order.map((key, idx) => {
    const q = seen.get(key);
    return { ...q, questionNumber: "Q" + (idx + 1) };
  });
}

function parseQuestionsFromOutlineList() {
  const rows = document.querySelectorAll('.questionOutline--question, .submissionOutline--question, [class*="questionOutline--question"], [class*="submissionOutline--question"]');
  if (rows.length === 0) {
    const byId = document.querySelectorAll('[id^="question_"]');
    if (byId.length === 0) return [];
    const ordered = Array.from(byId).sort((a, b) => {
      const na = parseInt((a.id || "").replace(/\D/g, ""), 10) || 0;
      const nb = parseInt((b.id || "").replace(/\D/g, ""), 10) || 0;
      return na - nb;
    });
    return ordered.map((row, idx) => {
      const text = row.textContent || "";
      const scoreM = text.match(/([\d.]+)\s*\/\s*([\d.]+)\s*pts?/);
      if (!scoreM) return null;
      const earned = parseFloat(scoreM[1]);
      const total = parseFloat(scoreM[2]);
      if (total <= 0 || total > 500) return null;
      const idNum = (row.id || "").match(/question_(\d+)/i);
      const num = idNum ? idNum[1] : String(idx + 1);
      const title = text.replace(/Question\s+\d+[^\d]*/i, "").replace(/[\d.]+\/[\d.]+.*/, "").trim().replace(/\s+/g, " ").slice(0, 80);
      return {
        questionNumber: "Q" + num,
        questionTitle: title || "Question " + num,
        pointsEarned: earned,
        pointsTotal: total,
        rubricFeedback: extractFeedbackForQuestion(num),
        studentWork: "[See Gradescope submission for full content]",
      };
    }).filter(Boolean);
  }
  const questions = [];
  rows.forEach((row, idx) => {
    const text = row.textContent || "";
    const scoreM = text.match(/([\d.]+)\s*\/\s*([\d.]+)\s*pts?/);
    if (!scoreM) return;
    const earned = parseFloat(scoreM[1]);
    const total = parseFloat(scoreM[2]);
    if (total <= 0 || total > 500) return;
    const num = String(idx + 1);
    const title = text.replace(/Question\s+\d+[^\d]*/i, "").replace(/[\d.]+\/[\d.]+.*/, "").trim().replace(/\s+/g, " ").slice(0, 80);
    questions.push({
      questionNumber: "Q" + num,
      questionTitle: title || "Question " + num,
      pointsEarned: earned,
      pointsTotal: total,
      rubricFeedback: extractFeedbackForQuestion(num),
      studentWork: "[See Gradescope submission for full content]",
    });
  });
  return questions;
}

function filterOutTotalScore(questions, meta) {
  if (!meta || questions.length === 0) return questions;
  return questions.filter((q) => {
    // Only remove rows whose TITLE looks like a "Total" summary row — never filter
    // by score match, because a real question can coincidentally have the same
    // score as the meta total (especially when the meta total is wrong).
    const title = (q.questionTitle || "").trim();
    if (/^total\s*points?\b|overall\s*score|^\d+\.?\d*\s*\/\s*\d+\.?\d*\s*pts?$/i.test(title)) {
      return false;
    }
    return true;
  });
}

function parseQuestionsFromPageText() {
  const pageText = (document.body && (document.body.textContent || document.body.innerText)) || document.documentElement.textContent || "";
  const seen = new Set();
  const questions = [];
  const patterns = [
    /Question\s+(\d+):\s*([^(]+?)\s*\(([\d.]+)\s*\/\s*([\d.]+)\s*pts?\)/gi,
    /Question\s+(\d+):\s*([^(]+?)\s*\(([\d.]+)\s*\/\s*([\d.]+)\)/gi,
    /Question\s+(\d+):\s*([^\d(]+?)\s+([\d.]+)\s*\/\s*([\d.]+)\s*pts?/gi,
    /(\d+)\.\s+(.+?)\s+([\d.]+)\s*\/\s*([\d.]+)\s*pts?/g,
    /(\d+)[.:]\s+(.+?)\s*\(([\d.]+)\s*\/\s*([\d.]+)\s*pts?\)/gi,
    /(\d+)[.:]\s+(.+?)\s+([\d.]+)\s*\/\s*([\d.]+)\s*pts?/gi,
  ];
  const lines = pageText.split(/\r?\n/);
  for (const line of lines) {
    for (const regex of patterns) {
      regex.lastIndex = 0;
      const m = regex.exec(line.trim());
      if (m) {
        const num = m[1];
        if (seen.has(num)) continue;
        const title = (m[2] || "").trim().replace(/\s+/g, " ").slice(0, 80);
        const earned = parseFloat(m[3]);
        const total = parseFloat(m[4]);
        if (total > 0 && !isNaN(earned)) {
          seen.add(num);
          questions.push({
            questionNumber: "Q" + num,
            questionTitle: title || "Question " + num,
            pointsEarned: earned,
            pointsTotal: total,
            rubricFeedback: extractFeedbackForQuestion(num),
            studentWork: "[See Gradescope submission for full content]",
          });
        }
        break;
      }
    }
  }
  return questions.sort((a, b) => parseInt(a.questionNumber.slice(1), 10) - parseInt(b.questionNumber.slice(1), 10));
}

function parseQuestionsFromFullPage() {
  const pageText = (document.body?.textContent || document.body?.innerText || document.documentElement?.textContent || "") + " ";
  const seen = new Set();
  const questions = [];
  const patterns = [
    /Question\s+(\d+)\s*[:\s]\s*([^(]*?)\s*\(?\s*([\d.]+)\s*\/\s*([\d.]+)\s*pts?\)?/gi,
    /(?:\bQuestion\s+)?(\d+)[.:]\s+(?![0-9./])([^(]*?)\s*\(?\s*([\d.]+)\s*\/\s*([\d.]+)\s*pts?\)?/g,
  ];
  for (const regex of patterns) {
    regex.lastIndex = 0;
    let m;
    while ((m = regex.exec(pageText)) !== null) {
      const num = m[1];
      if (seen.has(num)) continue;
      const title = (m[2] || "").trim().replace(/\s+/g, " ").slice(0, 80);
      const earned = parseFloat(m[3]);
      const total = parseFloat(m[4]);
      if (total > 0 && total <= 500 && !isNaN(earned)) {
        seen.add(num);
        questions.push({
          questionNumber: "Q" + num,
          questionTitle: title || "Question " + num,
          pointsEarned: earned,
          pointsTotal: total,
          rubricFeedback: extractFeedbackForQuestion(num),
          studentWork: "[See Gradescope submission for full content]",
        });
      }
    }
    if (questions.length > 0) break;
  }
  return questions.sort((a, b) => parseInt(a.questionNumber.slice(1), 10) - parseInt(b.questionNumber.slice(1), 10));
}

function parseQuestionsFromDOM() {
  const questions = [];
  const containers = document.querySelectorAll(
    '.questionOutline--question, [class*="questionOutline"], [class*="submissionFeedback"] [class*="item"], [class*="rubric"] [class*="item"], [id^="question"], a[href*="#question"], [class*="Question"]'
  );
  const seen = new Set();
  containers.forEach((el, idx) => {
    const text = el.textContent || "";
    const scoreM = text.match(/([\d.]+)\s*\/\s*([\d.]+)\s*pts?/);
    if (!scoreM || parseFloat(scoreM[2]) <= 0 || parseFloat(scoreM[2]) > 500) return;
    const numM = text.match(/Question\s+(\d+)\s*[:\s]/i);
    const num = numM ? numM[1] : String(idx + 1);
    const key = num + "-" + scoreM[1] + "/" + scoreM[2];
    if (seen.has(key)) return;
    seen.add(key);
    const q = parseQuestionContainer(el, parseInt(num, 10) - 1);
    q.questionNumber = "Q" + num;
    if (q.pointsTotal > 0) questions.push(q);
  });
  return questions.sort((a, b) => parseInt(a.questionNumber.slice(1), 10) - parseInt(b.questionNumber.slice(1), 10));
}

function parseQuestionsFromScoreElements() {
  const questions = [];
  const allElements = document.querySelectorAll("div, span, li, td, a, button, [role='button'], p");
  const seen = new Set();
  for (const el of allElements) {
    const text = (el.textContent || "").trim();
    if (text.length < 10 || text.length > 600) continue;
    const childCount = el.querySelectorAll("*").length;
    if (childCount > 30) continue;
    if (/^total\s*points?\b|overall\s*score\b/i.test(text)) continue;
    const qMatch = text.match(/Question\s+(\d+)\s*[:\s]/i);
    if (!qMatch) continue;
    const num = qMatch[1];
    const scoreMatch = text.match(/([\d.]+)\s*\/\s*([\d.]+)\s*pts?/);
    if (!scoreMatch) continue;
    const earned = parseFloat(scoreMatch[1]);
    const total = parseFloat(scoreMatch[2]);
    if (total <= 0 || total > 500) continue;
    const key = num + "-" + earned + "/" + total;
    if (seen.has(key)) continue;
    seen.add(key);
    const title = text.replace(/Question\s+\d+\s*[:\s]/i, "").replace(/\([\d.]+\/[\d.]+[^)]*\)/g, "").trim().slice(0, 60);
    questions.push({
      questionNumber: "Q" + num,
      questionTitle: title || "Question " + num,
      pointsEarned: earned,
      pointsTotal: total,
      rubricFeedback: extractFeedbackForQuestion(num),
      studentWork: "[See Gradescope submission for full content]",
    });
  }
  if (questions.length > 0) {
    return questions.sort((a, b) => parseInt(a.questionNumber.slice(1), 10) - parseInt(b.questionNumber.slice(1), 10));
  }
  for (const el of allElements) {
    const scoreMatch = (el.textContent || "").match(/([\d.]+)\s*\/\s*([\d.]+)\s*pts?/);
    if (!scoreMatch) continue;
    const earned = parseFloat(scoreMatch[1]);
    const total = parseFloat(scoreMatch[2]);
    if (total <= 0 || total > 500) continue;
    let p = el;
    let num = null;
    for (let i = 0; i < 5 && p; i++) {
      p = p.parentElement;
      if (!p) break;
      const qMatch = (p.textContent || "").match(/Question\s+(\d+)\s*[:\s]/i);
      if (qMatch) {
        num = qMatch[1];
        break;
      }
    }
    if (!num) continue;
    const key = num + "-" + earned + "/" + total;
    if (seen.has(key)) continue;
    seen.add(key);
    const text = (el.textContent || p?.textContent || "").trim();
    const title = text.replace(/Question\s+\d+\s*[:\s]/i, "").replace(/\([\d.]+\/[\d.]+[^)]*\)/g, "").trim().slice(0, 60);
    questions.push({
      questionNumber: "Q" + num,
      questionTitle: title || "Question " + num,
      pointsEarned: earned,
      pointsTotal: total,
      rubricFeedback: extractFeedbackForQuestion(num),
      studentWork: "[See Gradescope submission for full content]",
    });
  }
  return questions.sort((a, b) => parseInt(a.questionNumber.slice(1), 10) - parseInt(b.questionNumber.slice(1), 10));
}

function extractFeedbackForQuestion(qNum) {
  const all = [];
  const feedbackEls = document.querySelectorAll(
    '[class*="feedback"], [class*="comment"], [class*="rubric"], [class*="annotation"]'
  );
  for (const el of feedbackEls) {
    const text = el.textContent.trim();
    if (!text || text.length > 5000) continue;
    const parent = el.closest("[class*='question']") || el.parentElement;
    const qLabel = "Question\\s+(?<![0-9])" + qNum + "(?![0-9])";
    if (parent && new RegExp(qLabel).test(parent.textContent)) {
      all.push(text);
    }
  }
  if (all.length === 0) {
    const anyFeedback = document.querySelectorAll('[class*="feedback"], [class*="rubric"]');
    for (const el of anyFeedback) {
      all.push(el.textContent.trim().substring(0, 500));
    }
  }
  return all.join("\n\n") || "No rubric feedback extracted";
}

function parseQuestionContainer(container, index) {
  const titleEl = container.querySelector(
    '[class*="title"], [class*="name"], h3, h4'
  );
  const rawTitle = titleEl ? titleEl.textContent.trim() : "";

  const questionNumber = `Q${index + 1}`;
  const questionTitle = rawTitle || `Question ${index + 1}`;

  let pointsEarned = 0;
  let pointsTotal = 0;

  const scoreEls = container.querySelectorAll(
    '[class*="score"], [class*="Score"], [class*="points"]'
  );
  for (const el of scoreEls) {
    const m = el.textContent.match(/([\d.]+)\s*\/\s*([\d.]+)/);
    if (m) {
      pointsEarned = parseFloat(m[1]);
      pointsTotal = parseFloat(m[2]);
      break;
    }
  }

  const feedbackEls = container.querySelectorAll(
    '[class*="comment"], [class*="feedback"], [class*="rubricItem"], [class*="annotation"]'
  );
  const rubricFeedback = Array.from(feedbackEls)
    .map((el) => el.textContent.trim())
    .filter(Boolean)
    .join("\n");

  let studentWork = "";
  const iframe = container.querySelector("iframe");
  if (iframe) {
    studentWork = "[PDF submission — feedback based on rubric items only]";
  } else {
    const codeBlocks = container.querySelectorAll(
      "pre, code, [class*='response'], [class*='answer'], textarea"
    );
    if (codeBlocks.length > 0) {
      studentWork = Array.from(codeBlocks)
        .map((el) => el.textContent.trim())
        .join("\n\n");
    } else {
      const contentArea = container.querySelector(
        '[class*="content"], [class*="body"], [class*="response"]'
      );
      studentWork = contentArea
        ? contentArea.textContent.trim()
        : container.textContent.substring(0, 2000).trim();
    }
  }

  return {
    questionNumber,
    questionTitle,
    pointsEarned,
    pointsTotal,
    rubricFeedback: rubricFeedback || "No rubric feedback available",
    studentWork: studentWork || "No student work extracted",
  };
}

function extractAllTextFeedback() {
  const els = document.querySelectorAll(
    '[class*="comment"], [class*="feedback"], [class*="rubric"]'
  );
  return Array.from(els)
    .map((el) => el.textContent.trim())
    .filter(Boolean)
    .join("\n");
}

function extractAllStudentWork() {
  const iframes = document.querySelectorAll("iframe");
  if (iframes.length > 0) {
    return "[PDF submission — feedback based on rubric items only]";
  }
  const workEls = document.querySelectorAll(
    'pre, code, [class*="answer"], [class*="response"], textarea'
  );
  if (workEls.length > 0) {
    return Array.from(workEls)
      .map((el) => el.textContent.trim())
      .join("\n\n");
  }
  return "No student work extracted";
}

// ─── Concept color helper ───
function conceptColor(concept) {
  let hash = 0;
  for (let i = 0; i < concept.length; i++) {
    hash = concept.charCodeAt(i) + ((hash << 5) - hash);
  }
  const hue = Math.abs(hash) % 360;
  return `hsl(${hue}, 50%, 65%)`;
}

// ─── Simple markdown renderer (bold, italic, code, paragraphs) ───
function renderMarkdown(md) {
  if (!md) return "";
  return md
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/`([^`]+)`/g, '<code class="gr-code">$1</code>')
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/\*(.+?)\*/g, "<em>$1</em>")
    .replace(/\n{2,}/g, "</p><p>")
    .replace(/\n/g, "<br>")
    .replace(/^/, "<p>")
    .replace(/$/, "</p>");
}

// ─── Gradescope JSON API integration ───

async function fetchSubmissionJSON() {
  const match = window.location.href.match(
    /\/courses\/(\d+)\/assignments\/(\d+)\/submissions\/(\d+)/
  );
  if (!match) return null;
  const [, courseId, assignmentId, submissionId] = match;
  try {
    // Fetch without only_keys so we get score, max_score, text_files, file_comments, etc.
    const resp = await fetch(
      `/courses/${courseId}/assignments/${assignmentId}/submissions/${submissionId}.json?content=react`,
      { credentials: "include" }
    );
    if (!resp.ok) return null;
    return await resp.json();
  } catch {
    return null;
  }
}

async function fetchSubmissionPDF() {
  const match = window.location.href.match(
    /\/courses\/(\d+)\/assignments\/(\d+)\/submissions\/(\d+)/
  );
  if (!match) return null;
  const [, courseId, assignmentId, submissionId] = match;

  // Highest-priority: grab the PDF URL directly from any iframe on the page.
  // Gradescope renders the student submission inside an iframe whose src is a
  // signed S3 URL — this is the most reliable source of the actual PDF.
  const iframeSrcs = Array.from(document.querySelectorAll("iframe"))
    .map((f) => f.src)
    .filter((s) => s && (s.includes(".pdf") || s.includes("amazonaws") || s.includes("gradescope.com/courses")));

  const hardcodedCandidates = [
    `/courses/${courseId}/assignments/${assignmentId}/submissions/${submissionId}.pdf`,
    `/courses/${courseId}/assignments/${assignmentId}/submissions/${submissionId}/download`,
    `/courses/${courseId}/assignments/${assignmentId}/submissions/${submissionId}/original`,
  ];

  const candidates = [...iframeSrcs, ...hardcodedCandidates];

  for (const url of candidates) {
    try {
      const resp = await fetch(url, { credentials: "include" });
      if (!resp.ok) continue;
      const buffer = await resp.arrayBuffer();
      if (buffer.byteLength < 100) continue; // too small to be a real PDF
      if (buffer.byteLength > 10 * 1024 * 1024) continue; // skip >10 MB
      // Verify PDF magic bytes (%PDF-)
      const header = new Uint8Array(buffer.slice(0, 5));
      const magic = String.fromCharCode(...header);
      if (!magic.startsWith("%PDF")) continue;
      const bytes = new Uint8Array(buffer);
      let binary = "";
      const chunk = 8192;
      for (let i = 0; i < bytes.length; i += chunk) {
        binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
      }
      console.log("[GradeReview] PDF fetched from:", url, `(${Math.round(buffer.byteLength / 1024)} KB)`);
      return btoa(binary);
    } catch {
      continue;
    }
  }
  console.warn("[GradeReview] PDF download failed for all URL patterns");
  return null;
}

async function getAPIStudentWork(apiData) {
  // Code submissions: fetch text file contents
  if (apiData?.text_files?.length) {
    const parts = await Promise.all(
      apiData.text_files.slice(0, 5).map(async (f) => {
        const url = f?.file?.url;
        if (!url) return null;
        try {
          const resp = await fetch(url);
          if (!resp.ok) return null;
          const content = await resp.text();
          const filename = f.file_name || f.path || "file";
          return content ? `// ${filename}\n${content}` : null;
        } catch {
          return null;
        }
      })
    );
    const result = parts.filter(Boolean).join("\n\n---\n\n") || null;
    if (result) return result;
  }
  // PDF/written submissions: no text files available
  return null;
}

// Returns a map of { [questionNumber]: rubricFeedbackString } or null
function getAPIRubricPerQuestion(apiData) {
  if (!apiData) return null;

  // Gradescope React API: submission_questions is the most reliable source
  const sqList =
    apiData.submission_questions ||
    apiData.submission?.submission_questions ||
    apiData.questions ||
    apiData.submission?.questions ||
    null;

  if (!sqList?.length) {
    console.warn("[GradeReview] No per-question rubric data found in API. Top-level keys:", Object.keys(apiData));
    return null;
  }

  console.log("[GradeReview] Found submission_questions, count:", sqList.length);
  const map = {};
  sqList.forEach((sq, idx) => {
    // Question number can be stored as sq.question_number, sq.number, or inferred from index
    const num = sq.question_number || sq.number || String(idx + 1);
    const key = "Q" + num;

    // Collect rubric item descriptions that were applied
    const rubricLines = [];

    // Applied rubric items (checked boxes)
    const rubricItems = sq.rubric_items || sq.applied_rubric_items || [];
    rubricItems.forEach((item) => {
      const desc = item.description || item.name || "";
      const pts = item.weight != null ? ` (${item.weight > 0 ? "+" : ""}${item.weight} pts)` : "";
      if (desc) rubricLines.push(desc + pts);
    });

    // TA comments / annotations
    const comments = sq.comments || sq.annotations || [];
    comments.forEach((c) => {
      const text = c.comment || c.text || c.body || "";
      if (text) rubricLines.push(text);
    });

    // Score info
    const earned = sq.score ?? sq.points_earned ?? sq.earned;
    const total = sq.max_score ?? sq.points ?? sq.total;
    const scoreStr = (earned != null && total != null) ? ` [${earned}/${total} pts]` : "";

    if (rubricLines.length > 0 || scoreStr) {
      map[key] = rubricLines.join("\n") + scoreStr;
    }
  });

  console.log("[GradeReview] Per-question rubric map keys:", Object.keys(map));
  return Object.keys(map).length > 0 ? map : null;
}

function getAPIRubricFeedback(apiData) {
  // Inline code comments (programming assignments)
  if (!apiData?.file_comments?.length) return null;
  return apiData.file_comments
    .map((c) => {
      const line = c.line ? ` (line ${c.line})` : "";
      const file = c.path || c.filename || "";
      const text = c.comment || c.text || "";
      return file ? `[${file}${line}]: ${text}` : text;
    })
    .filter(Boolean)
    .join("\n");
}

// ─── Check if assignment is graded (only show button then) ───
function isAssignmentGraded() {
  const statusSelectors = [
    ".submissionStatus--status",
    "[class*='submissionStatus']",
    "[class*='submission-status']",
    ".pageHeader--submissionStatus",
    "[class*='statusBadge']",
    "[class*='Status']",
  ];
  for (const sel of statusSelectors) {
    const el = document.querySelector(sel);
    if (el && /graded/i.test(el.textContent.trim())) return true;
  }
  const all = document.querySelectorAll("[class*='status'], [class*='Status']");
  for (const el of all) {
    if (/^graded$/i.test(el.textContent.trim())) return true;
  }
  return false;
}

// ─── Inject "Generate Review" button ───
function injectGenerateButton() {
  if (document.getElementById("gr-generate-btn")) return;
  if (!isAssignmentGraded()) return;

  const assignmentTitleEl =
    document.querySelector(".js-assignmentTitle") ||
    document.querySelector('[data-react-class="AssignmentTitle"]') ||
    document.querySelector(".pageHeader--title") ||
    document.querySelector("h1");

  const btn = document.createElement("button");
  btn.id = "gr-generate-btn";
  btn.innerHTML = "✦ Generate Review";
  btn.className = "gr-generate-btn";

  if (assignmentTitleEl && assignmentTitleEl.parentNode) {
    const wrapper = document.createElement("div");
    wrapper.className = "gr-title-block";
    assignmentTitleEl.parentNode.insertBefore(wrapper, assignmentTitleEl);
    wrapper.appendChild(assignmentTitleEl);
    wrapper.appendChild(btn);
  } else {
    document.body.appendChild(btn);
  }

  btn.addEventListener("click", handleGenerateClick);
}

async function handleGenerateClick() {
  const btn = document.getElementById("gr-generate-btn");

  let authState = null;
  try {
    authState = await chrome.runtime.sendMessage({ action: "GET_AUTH_STATE" });
  } catch (_err) {
    showTooltip(btn, "Extension error — try reloading the extension or the page.");
    return;
  }

  if (!authState?.uid || !authState?.token) {
    showTooltip(btn, "Please log in at ScopePlus first");
    return;
  }

  btn.innerHTML =
    '<span class="gr-spinner"></span> Generating…';
  btn.disabled = true;
  btn.classList.add("gr-disabled");

  try {
    const meta = parseAssignmentMeta();

    // Scroll question list so off-screen/lazy-rendered questions are loaded
    await scrollQuestionListIntoView();

    // Fetch JSON API, DOM questions, and submission PDF in parallel
    let [apiData, allQuestions, pdfBase64] = await Promise.all([
      fetchSubmissionJSON(),
      Promise.resolve(parseQuestions()),
      fetchSubmissionPDF(),
    ]);
    if (allQuestions.length === 0) {
      await new Promise((r) => setTimeout(r, 1500));
      allQuestions = parseQuestions();
    }
    if (allQuestions.length === 0) {
      await scrollQuestionListIntoView();
      await new Promise((r) => setTimeout(r, 800));
      allQuestions = parseQuestions();
    }
    if (allQuestions.length === 0) {
      await new Promise((r) => setTimeout(r, 3000));
      allQuestions = parseQuestions();
    }

    // Log the full API response so we can see exactly what fields Gradescope returns
    if (apiData) {
      console.log("[GradeReview] Full API response:", JSON.stringify(apiData).slice(0, 6000));
      // Log first submission_question entry in full so we know what fields are available
      const sqSample = apiData.submission_questions?.[0] || apiData.submission?.submission_questions?.[0] || apiData.questions?.[0];
      if (sqSample) console.log("[GradeReview] First submission_question sample:", JSON.stringify(sqSample).slice(0, 2000));
      else console.warn("[GradeReview] No submission_questions/questions array found in API response");
      const topKeys = Object.keys(apiData);
      console.log("[GradeReview] API response top-level keys:", topKeys);
      // Log any URL-like fields that might point to the submission PDF
      const urlFields = {};
      function findUrls(obj, prefix) {
        if (!obj || typeof obj !== "object") return;
        for (const k of Object.keys(obj)) {
          const val = obj[k];
          const key = prefix ? `${prefix}.${k}` : k;
          if (typeof val === "string" && (val.startsWith("http") || val.includes("amazonaws") || val.includes(".pdf"))) {
            urlFields[key] = val;
          } else if (typeof val === "object" && val !== null && !Array.isArray(val)) {
            findUrls(val, key);
          }
        }
      }
      findUrls(apiData, "");
      if (Object.keys(urlFields).length > 0) {
        console.log("[GradeReview] URL fields in API response:", urlFields);
      }
      // Log iframes on the page
      const iframes = Array.from(document.querySelectorAll("iframe")).map((f) => ({ src: f.src, id: f.id, className: f.className }));
      console.log("[GradeReview] Iframes on page:", iframes);
    } else {
      console.warn("[GradeReview] API returned null — submission JSON unavailable");
    }

    // Override DOM-scraped score with authoritative API score when available
    if (apiData) {
      // Try every known Gradescope field name for earned/max score
      // Note: `??` skips null/undefined but NOT "0", so use a helper that also skips NaN
      function firstValidFloat(obj, keys) {
        for (const k of keys) {
          const v = parseFloat(obj[k]);
          if (!isNaN(v)) return v;
        }
        return NaN;
      }
      const earnedKeys = ["score", "earned_points", "total_score", "points_earned", "grade"];
      const maxKeys   = ["max_score", "max_points", "total_points", "points_possible", "out_of"];

      // Gradescope sometimes nests under .submission
      const sources = [apiData.submission, apiData].filter(Boolean);
      let apiEarned = NaN, apiMax = NaN;
      for (const src of sources) {
        const e = firstValidFloat(src, earnedKeys);
        const m = firstValidFloat(src, maxKeys);
        if (!isNaN(e) && !isNaN(m) && m > 0) { apiEarned = e; apiMax = m; break; }
      }

      if (!isNaN(apiEarned) && !isNaN(apiMax) && apiMax > 0) {
        console.log(`[GradeReview] Score from API: ${apiEarned} / ${apiMax} (was DOM: ${meta.totalScore} / ${meta.maxScore})`);
        meta.totalScore = apiEarned;
        meta.maxScore = apiMax;
      } else {
        console.warn("[GradeReview] Could not parse score from API data — using DOM score:", meta.totalScore, "/", meta.maxScore);
        // Log all keys we tried so it's easy to add new ones
        const allSrcKeys = sources.map(s => Object.keys(s));
        console.warn("[GradeReview] API score source keys:", allSrcKeys);
      }
    }
    // If meta score still looks like it came from a single sub-question
    // (i.e., it matches one of the parsed questions exactly), override it with
    // the sum of all question scores, which is always more accurate.
    if (allQuestions.length > 1) {
      const sumEarned = allQuestions.reduce((s, q) => s + (q.pointsEarned || 0), 0);
      const sumMax    = allQuestions.reduce((s, q) => s + (q.pointsTotal  || 0), 0);
      const matchesSingleQ = allQuestions.some(
        (q) => Math.abs(q.pointsEarned - meta.totalScore) < 0.01 && Math.abs(q.pointsTotal - meta.maxScore) < 0.01
      );
      if (sumMax > 0 && matchesSingleQ) {
        console.warn(`[GradeReview] meta score (${meta.totalScore}/${meta.maxScore}) matched a single question — overriding with question sum: ${sumEarned}/${sumMax}`);
        meta.totalScore = sumEarned;
        meta.maxScore   = sumMax;
      }
    }

    console.log(`[GradeReview] pdfBase64: ${pdfBase64 ? `yes (${Math.round(pdfBase64.length * 0.75 / 1024)} KB decoded)` : "null — Claude will not see student work"}`);
    console.log("[GradeReview] Questions passed to review:", allQuestions.length, allQuestions.map(q => `${q.questionNumber}: ${q.pointsEarned}/${q.pointsTotal}`));

    // If the API response contains a direct PDF URL, try that as the highest-priority source
    if (apiData && !pdfBase64) {
      const pdfUrl = apiData.submission_pdf_url || apiData.pdf_url || apiData.file_url ||
        apiData.submission?.submission_pdf_url || apiData.submission?.pdf_url;
      if (pdfUrl) {
        console.log("[GradeReview] Trying PDF URL from API response:", pdfUrl);
        try {
          const resp = await fetch(pdfUrl, { credentials: "include" });
          if (resp.ok) {
            const buffer = await resp.arrayBuffer();
            if (buffer.byteLength <= 10 * 1024 * 1024) {
              const bytes = new Uint8Array(buffer);
              let binary = "";
              const chunk = 8192;
              for (let i = 0; i < bytes.length; i += chunk) {
                binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
              }
              pdfBase64 = btoa(binary);
              console.log("[GradeReview] PDF fetched from API URL:", Math.round(buffer.byteLength / 1024), "KB");
            }
          }
        } catch {
          console.warn("[GradeReview] Failed to fetch PDF from API URL");
        }
      }
    }

    // Enrich with API data where available
    const apiStudentWork = apiData ? await getAPIStudentWork(apiData) : null;
    const apiRubricFeedback = getAPIRubricFeedback(apiData);       // inline code comments
    const apiRubricPerQ    = getAPIRubricPerQuestion(apiData);      // per-question rubric items

    const enrichedQuestions = allQuestions.map((q) => {
      const perQFeedback = apiRubricPerQ ? apiRubricPerQ[q.questionNumber] : null;
      let rubricFeedback = q.rubricFeedback;
      if (perQFeedback) {
        rubricFeedback = perQFeedback;
      } else if (apiRubricFeedback) {
        rubricFeedback = `${q.rubricFeedback}\n\nGrader inline comments:\n${apiRubricFeedback}`;
      }
      return { ...q, studentWork: apiStudentWork || q.studentWork, rubricFeedback };
    });

    // Log what we're actually sending to the AI so it's easy to debug in DevTools
    console.log("[GradeReview] Enriched questions being sent to AI:");
    enrichedQuestions.forEach((q) => {
      console.log(
        `  ${q.questionNumber} (${q.pointsEarned}/${q.pointsTotal})\n` +
        `    rubricFeedback: ${(q.rubricFeedback || "").slice(0, 200)}\n` +
        `    studentWork:    ${(q.studentWork || "").slice(0, 200)}`
      );
    });

    const questions = enrichedQuestions.filter(
      (q) => q.pointsTotal === 0 || q.pointsEarned < q.pointsTotal
    );

    if (questions.length === 0) {
      if (allQuestions.length > 0) {
        questions.push(...allQuestions);
      } else {
        btn.innerHTML = "✦ Generate Review";
        btn.classList.remove("gr-disabled");
        btn.disabled = false;
        showTooltip(btn, "Could not detect questions — try refreshing the page.");
        return;
      }
    }

    const response = await chrome.runtime.sendMessage({
      action: "GENERATE_REVIEW",
      questions,
      meta,
      pdfBase64: pdfBase64 || null,
    });

    if (response.success) {
      currentReport = response.report;
      btn.innerHTML = "✦ Review Ready";
      btn.classList.remove("gr-disabled");
      btn.classList.add("gr-ready");
      btn.disabled = false;

      injectPerQuestionButtons(response.report.questions);
      injectOverviewButton(response.report);
    } else {
      btn.innerHTML = "✦ Generation Failed — Retry";
      btn.classList.remove("gr-disabled");
      btn.disabled = false;
      showTooltip(btn, response.error || "Review generation failed — try again");
    }
  } catch (error) {
    btn.innerHTML = "✦ Generation Failed — Retry";
    btn.classList.remove("gr-disabled");
    btn.disabled = false;
    showTooltip(btn, "Review generation failed — try again");
  }
}

function showTooltip(anchor, text) {
  let tooltip = document.getElementById("gr-tooltip");
  if (tooltip) tooltip.remove();

  tooltip = document.createElement("div");
  tooltip.id = "gr-tooltip";
  tooltip.className = "gr-tooltip";
  tooltip.textContent = text;
  document.body.appendChild(tooltip);

  const rect = anchor.getBoundingClientRect();
  tooltip.style.top = `${rect.bottom + 8}px`;
  tooltip.style.right = `${window.innerWidth - rect.right}px`;

  setTimeout(() => tooltip.remove(), 4000);
}

// ─── Per-question "View Feedback" buttons ───
function injectPerQuestionButtons(questions) {
  const containers = document.querySelectorAll(
    '.questionOutline--question, [class*="questionOutline"], [id^="question_"]'
  );

  containers.forEach((container, index) => {
    if (index >= questions.length) return;
    if (container.querySelector(".gr-feedback-btn")) return;

    const q = questions[index];
    const btn = document.createElement("button");
    btn.className = "gr-feedback-btn";
    btn.textContent = "View Feedback";
    btn.addEventListener("click", () => openFeedbackPanel(q));

    const scoreEl = container.querySelector(
      '[class*="score"], [class*="Score"]'
    );
    if (scoreEl) {
      scoreEl.parentNode.insertBefore(btn, scoreEl.nextSibling);
    } else {
      container.appendChild(btn);
    }
  });
}

// ─── Feedback slide-in panel ───
function openFeedbackPanel(question) {
  closeFeedbackPanel();

  const panel = document.createElement("div");
  panel.id = "gr-feedback-panel";
  panel.className = "gr-feedback-panel";

  const statusColors = {
    correct: "#22c55e",
    partial: "#f59e0b",
    incorrect: "#ef4444",
  };
  const statusLabels = {
    correct: "Correct",
    partial: "Partial Credit",
    incorrect: "Incorrect",
  };

  const color = conceptColor(question.conceptTag);

  panel.innerHTML = `
    <div class="gr-panel-header">
      <div class="gr-panel-title-row">
        <span class="gr-panel-qnum">${question.questionNumber}</span>
        <span class="gr-concept-badge" style="background: ${color}20; color: ${color}; border-color: ${color}40;">${question.conceptTag}</span>
      </div>
      <button class="gr-panel-close" id="gr-panel-close">&times;</button>
    </div>
    <div class="gr-panel-body">
      <div class="gr-panel-score">
        ${question.pointsEarned} / ${question.pointsTotal} points
      </div>
      <span class="gr-status-badge" style="background: ${statusColors[question.status]}20; color: ${statusColors[question.status]}; border-color: ${statusColors[question.status]}40;">
        ${statusLabels[question.status]}
      </span>
      <div class="gr-panel-section">
        <div class="gr-panel-section-title">What went wrong</div>
        <div class="gr-panel-section-content">${renderMarkdown(question.feedbackMarkdown)}</div>
      </div>
      <div class="gr-panel-section">
        <div class="gr-panel-section-title">How to improve</div>
        <div class="gr-panel-section-content">${renderMarkdown(question.howToImprove)}</div>
      </div>
    </div>
  `;

  document.body.appendChild(panel);
  requestAnimationFrame(() => panel.classList.add("gr-panel-open"));

  document
    .getElementById("gr-panel-close")
    .addEventListener("click", closeFeedbackPanel);
}

function closeFeedbackPanel() {
  const panel = document.getElementById("gr-feedback-panel");
  if (panel) {
    panel.classList.remove("gr-panel-open");
    setTimeout(() => panel.remove(), 300);
  }
}

// ─── Overview modal ───
function injectOverviewButton(report) {
  if (document.getElementById("gr-overview-btn")) return;

  const btn = document.createElement("button");
  btn.id = "gr-overview-btn";
  btn.className = "gr-overview-btn";
  btn.textContent = "Overview Report";
  btn.addEventListener("click", () => openOverviewModal(report));
  document.body.appendChild(btn);
}

function openOverviewModal(report) {
  closeOverviewModal();

  const overlay = document.createElement("div");
  overlay.id = "gr-overview-overlay";
  overlay.className = "gr-overview-overlay";

  const conceptsByTag = {};
  report.questions.forEach((q) => {
    if (!conceptsByTag[q.conceptTag]) conceptsByTag[q.conceptTag] = [];
    conceptsByTag[q.conceptTag].push(q);
  });

  const conceptBadgesHtml = report.conceptsToRevise
    .map((c) => {
      const color = conceptColor(c);
      return `<span class="gr-concept-badge" style="background: ${color}20; color: ${color}; border-color: ${color}40;">${c}</span>`;
    })
    .join("");

  const groupedHtml = Object.entries(conceptsByTag)
    .map(([tag, qs]) => {
      const color = conceptColor(tag);
      const cards = qs
        .map(
          (q) => `
        <div class="gr-q-card">
          <div class="gr-q-card-title">${q.questionNumber}: ${q.questionTitle}</div>
          <div class="gr-q-card-score">${q.pointsEarned}/${q.pointsTotal}</div>
          <div class="gr-q-card-summary">${(q.feedbackMarkdown || "").substring(0, 120)}…</div>
        </div>`
        )
        .join("");
      return `
        <div class="gr-concept-group">
          <div class="gr-concept-group-header">
            <span class="gr-concept-badge" style="background: ${color}20; color: ${color}; border-color: ${color}40;">${tag}</span>
          </div>
          ${cards}
        </div>`;
    })
    .join("");

  overlay.innerHTML = `
    <div class="gr-overview-modal">
      <div class="gr-modal-header">
        <h2 class="gr-modal-title">Overview Report</h2>
        <button class="gr-modal-close" id="gr-modal-close">&times;</button>
      </div>
      <div class="gr-modal-body">
        <div class="gr-modal-section">
          <div class="gr-modal-section-title">Concepts to Revise</div>
          <div class="gr-concepts-row">${conceptBadgesHtml}</div>
        </div>
        <div class="gr-modal-section">
          <div class="gr-modal-section-title">Questions by Concept</div>
          ${groupedHtml}
        </div>
        <div class="gr-modal-section">
          <a class="gr-website-link" href="${WEBSITE_URL}/report/${report.id}" target="_blank">View Full Report on ScopePlus →</a>
        </div>
      </div>
    </div>
  `;

  document.body.appendChild(overlay);
  requestAnimationFrame(() => overlay.classList.add("gr-overlay-open"));

  document
    .getElementById("gr-modal-close")
    .addEventListener("click", closeOverviewModal);
  overlay.addEventListener("click", (e) => {
    if (e.target === overlay) closeOverviewModal();
  });
}

function closeOverviewModal() {
  const overlay = document.getElementById("gr-overview-overlay");
  if (overlay) {
    overlay.classList.remove("gr-overlay-open");
    setTimeout(() => overlay.remove(), 300);
  }
}

// ─── Initialize (only on Gradescope submission pages) ───
if (/gradescope\.com\/courses\/.+\/assignments\/.+\/submissions\/.+/.test(window.location.href)) {
  injectGenerateButton();
  if (!document.getElementById("gr-generate-btn")) {
    setTimeout(injectGenerateButton, 2000);
  }
}
