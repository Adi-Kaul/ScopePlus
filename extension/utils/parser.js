function parseAssignmentMeta() {
  const assignmentNameEl =
    document.querySelector(".js-assignmentTitle") ||
    document.querySelector('[data-react-class="AssignmentTitle"]') ||
    document.querySelector("h1");
  const assignmentName = assignmentNameEl
    ? assignmentNameEl.textContent.trim()
    : "Unknown Assignment";

  const courseNameEl =
    document.querySelector(".courseHeader--name") ||
    document.querySelector(".courseHeader--title") ||
    document.querySelector('[class*="courseHeader"] a') ||
    document.querySelector(".sidebar--courseTitle");
  const className = courseNameEl
    ? courseNameEl.textContent.trim()
    : "Unknown Course";

  const courseCode = className.toLowerCase().replace(/\s+/g, "");

  let totalScore = 0;
  let maxScore = 0;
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

  if (maxScore === 0) {
    const allScoreEls = document.querySelectorAll(
      '[class*="score"], [class*="Score"]'
    );
    for (const el of allScoreEls) {
      const m = el.textContent.match(/([\d.]+)\s*\/\s*([\d.]+)/);
      if (m) {
        totalScore = parseFloat(m[1]);
        maxScore = parseFloat(m[2]);
        break;
      }
    }
  }

  return { assignmentName, className, courseCode, totalScore, maxScore };
}

function parseQuestions() {
  const questions = [];

  const questionContainers = document.querySelectorAll(
    '.questionOutline--question, [class*="questionOutline"], [id^="question_"]'
  );

  if (questionContainers.length > 0) {
    questionContainers.forEach((container, index) => {
      questions.push(parseQuestionContainer(container, index));
    });
    return questions;
  }

  const rubricSections = document.querySelectorAll(
    '[class*="rubric"], [class*="question"]'
  );
  if (rubricSections.length > 0) {
    let idx = 0;
    rubricSections.forEach((section) => {
      const hasScore = section.textContent.match(/([\d.]+)\s*\/\s*([\d.]+)/);
      if (hasScore) {
        questions.push(parseQuestionContainer(section, idx));
        idx++;
      }
    });
  }

  if (questions.length === 0) {
    questions.push({
      questionNumber: "Q1",
      questionTitle: "Full Assignment",
      pointsEarned: 0,
      pointsTotal: 0,
      rubricFeedback: extractAllTextFeedback(),
      studentWork: extractAllStudentWork(),
    });
  }

  return questions;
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
    studentWork =
      "[PDF submission — feedback based on rubric items only]";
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

export { parseAssignmentMeta, parseQuestions };
