/* CREST Examination — teacher marking workspace */
(() => {
  "use strict";
  const E = window.CREST_EXAM;
  const $ = id => document.getElementById(id);
  const examSelect = $("examSelect"), loadBtn = $("loadBtn"), refreshBtn = $("refreshBtn");
  const submissionList = $("submissionList"), answerPanel = $("answerPanel"), message = $("message");
  const pageError = $("pageError");
  if (!E || !examSelect || !loadBtn || !submissionList || !answerPanel) {
    if (pageError) pageError.textContent = "The marking scripts could not start. Please refresh this page.";
    return;
  }

  const client = E.getClient();
  const esc = value => E.escape(value ?? "");
  const arr = value => Array.isArray(value) ? value : [];
  const say = (value, type = "info") => E.message(message, value, type);
  let attempts = [], activeAttemptId = null, loading = false, saving = false;

  async function rpc(name, params = {}) {
    const { data, error } = await client.rpc(name, params);
    if (error) throw error;
    return data;
  }

  async function ensureStaff() { await E.requireTeacher(); }

  async function loadExams() {
    examSelect.disabled = true;
    examSelect.innerHTML = '<option value="">Loading examinations...</option>';
    if (pageError) pageError.textContent = "Connecting to CREST examination records...";
    try {
      await ensureStaff();
      const exams = arr(await rpc("crest_online_teacher_exams"));
      examSelect.innerHTML = '<option value="">Choose an examination</option>';
      exams.forEach(exam => {
        const option = document.createElement("option");
        option.value = exam.id;
        option.textContent = `${exam.title} — ${exam.subject || "No subject"} (${exam.status || "draft"})`;
        examSelect.appendChild(option);
      });
      const requested = new URLSearchParams(location.search).get("exam");
      if (requested && exams.some(exam => exam.id === requested)) examSelect.value = requested;
      if (!examSelect.value) {
        for (const exam of exams) {
          try {
            const rows = arr(await rpc("crest_online_teacher_submissions", { p_exam_id: exam.id }));
            if (rows.length) { examSelect.value = exam.id; break; }
          } catch (error) { console.warn("Submission check failed:", error); }
        }
      }
      if (!examSelect.value && exams.length) examSelect.value = exams[0].id;
      if (examSelect.value) await loadSubmissions();
      else {
        submissionList.textContent = exams.length ? "Choose an examination to see submitted papers." : "No examinations are assigned to this account.";
        answerPanel.innerHTML = '<div class="empty-state">Select an examination to begin marking.</div>';
        if (pageError) pageError.textContent = exams.length ? "Choose an examination to view submissions." : "No examinations are available for marking.";
      }
    } catch (error) {
      console.error("Load marking examinations:", error);
      examSelect.innerHTML = '<option value="">Could not load examinations</option>';
      say(error.message || String(error), "error");
      if (pageError) pageError.textContent = "Could not load marking workspace: " + (error.message || String(error));
    } finally { examSelect.disabled = false; }
  }

  function needsManualMark(q) {
    const type = String(q.question_type || "").toLowerCase();
    if (type !== "multiple_choice" && type !== "true_false") return true;
    return !arr(q.options).some(option => option.is_correct === true || String(option.is_correct).toLowerCase() === "true");
  }

  function describeAnswer(q) {
    const answer = String(q.answer_text ?? "").trim();
    const options = arr(q.options);
    if (answer) {
      const selected = options.find(o =>
        String(o.id ?? "") === answer ||
        String(o.label ?? "").toUpperCase() === answer.toUpperCase()
      );
      return selected ? `${selected.label || answer} — ${selected.text || ""}` : answer;
    }
    if (q.selected_option_id) {
      const selected = options.find(o => String(o.id ?? "") === String(q.selected_option_id));
      return selected ? `${selected.label || ""} — ${selected.text || ""}` : "An option was selected, but its label could not be resolved.";
    }
    return "No answer submitted.";
  }

  function renderSubmissionList() {
    if (!attempts.length) {
      submissionList.innerHTML = '<div class="empty-state">No submitted attempts were found for this examination.</div>';
      return;
    }
    submissionList.innerHTML = attempts.map(item => `
      <button type="button" class="submission-item ${item.attempt_id === activeAttemptId ? "active" : ""}" data-attempt="${esc(item.attempt_id)}">
        <strong>${esc(item.student_name || "Student")}</strong>
        <small>Student ID: ${esc(item.student_number || "—")}</small>
        <small>Submitted: ${esc(E.formatDate(item.submitted_at))}</small>
        <small>Manual marks: ${Number(item.manual_marks || 0).toFixed(2)} · ${esc(item.marking_status || "pending")}</small>
      </button>`).join("");
    submissionList.querySelectorAll("[data-attempt]").forEach(button => {
      button.addEventListener("click", () => {
        activeAttemptId = button.dataset.attempt;
        renderSubmissionList();
        renderAnswers(activeAttempt());
      });
    });
  }

  function activeAttempt() {
    return attempts.find(item => item.attempt_id === activeAttemptId) || null;
  }

  async function loadMedia(host) {
    try {
      const media = arr(await rpc("crest_online_teacher_media", {
        p_attempt_id: host.dataset.mediaAttempt,
        p_question_id: host.dataset.mediaQuestion
      }));
      if (!media.length) {
        host.innerHTML = "<strong>Student attachment</strong><p class='muted'>No photo or voice recording was attached to this answer.</p>";
        return;
      }
      const pieces = [];
      for (const item of media) {
        const { data, error } = await client.storage.from("crest-exam-answers").createSignedUrl(item.storage_path, 3600);
        if (error) throw error;
        const url = esc(data.signedUrl);
        if (item.media_type === "audio") {
          pieces.push(`<div class="media-preview"><audio controls preload="none" src="${url}"></audio><p><a href="${url}" target="_blank" rel="noopener">Open voice recording</a></p></div>`);
        } else {
          pieces.push(`<div class="media-preview"><a href="${url}" target="_blank" rel="noopener"><img src="${url}" alt="Student's handwritten answer" loading="lazy"></a><p><a href="${url}" target="_blank" rel="noopener">Open full-size answer photo</a></p></div>`);
        }
      }
      host.innerHTML = "<strong>Student attachment(s)</strong>" + pieces.join("");
    } catch (error) {
      host.innerHTML = "<strong>Attachments</strong><p class='muted'>Could not load attachments: " + esc(error.message || String(error)) + "</p>";
    }
  }

  function updateTotals(attempt) {
    const cards = [...answerPanel.querySelectorAll(".answer-card")];
    const entered = cards.reduce((sum, card) => {
      const value = card.querySelector(".awarded-marks").value;
      return sum + (value.trim() === "" ? 0 : Number(value));
    }, 0);
    const maxManual = cards.reduce((sum, card) => sum + Number(card.querySelector(".awarded-marks").max || 0), 0);
    const savedManual = Number(attempt.manual_marks || 0);
    const auto = Number(attempt.automatic_marks || 0);
    const total = Number(attempt.total_marks || 0);
    const summary = answerPanel.querySelector(".marking-summary");
    if (summary) summary.innerHTML = `
      <div><span>Automatic marks</span><strong>${auto.toFixed(2)}</strong></div>
      <div><span>Saved manual marks</span><strong>${savedManual.toFixed(2)}</strong></div>
      <div><span>Marks currently entered</span><strong>${entered.toFixed(2)} / ${maxManual.toFixed(2)}</strong></div>
      <div><span>Exam total available</span><strong>${total.toFixed(2)}</strong></div>`;
  }

  async function saveCard(card, attempt) {
    const input = card.querySelector(".awarded-marks");
    const status = card.querySelector(".mark-save-status");
    const marks = Number(input.value), max = Number(input.max);
    if (input.value.trim() === "" || !Number.isFinite(marks) || marks < 0 || marks > max) {
      status.textContent = `Enter a mark from 0 to ${max}.`;
      input.focus();
      throw new Error(`Question ${card.dataset.number}: enter a mark from 0 to ${max}.`);
    }
    status.textContent = "Saving...";
    const result = await rpc("crest_online_teacher_mark_answer", {
      p_attempt_id: attempt.attempt_id,
      p_question_id: card.dataset.question,
      p_marks: marks,
      p_feedback: card.querySelector(".teacher-feedback").value
    });
    const q = arr(attempt.questions).find(item => item.question_id === card.dataset.question);
    if (q) {
      q.awarded_marks = marks;
      q.teacher_feedback = card.querySelector(".teacher-feedback").value;
      q.marked_at = new Date().toISOString();
    }
    attempt.manual_marks = result.manual_marks ?? attempt.manual_marks;
    attempt.marking_status = result.marking_status ?? attempt.marking_status;
    status.textContent = "Saved successfully.";
    updateTotals(attempt);
    renderSubmissionList();
    return result;
  }

  function renderAnswers(attempt) {
    if (!attempt) {
      answerPanel.innerHTML = '<div class="empty-state">Select a submitted paper from the list.</div>';
      return;
    }
    const questions = arr(attempt.questions);
    if (!questions.length) {
      answerPanel.innerHTML = `<div class="empty-state"><h3>${esc(attempt.student_name || "Student")}</h3><p>No questions were linked to this submission. Check the examination question list.</p></div>`;
      return;
    }
    answerPanel.innerHTML = `
      <div class="answer-student-heading">
        <h3>${esc(attempt.student_name || "Student")}</h3>
        <p class="muted">Student ID: ${esc(attempt.student_number || "—")} · Submitted: ${esc(E.formatDate(attempt.submitted_at))}</p>
      </div>
      <div class="marking-summary" aria-live="polite"></div>
      <div class="marking-actions">
        <button type="button" class="save-all-marks">Save all marks</button>
        <button type="button" class="confirm-result-btn secondary">Confirm &amp; publish result</button>
        <span class="confirm-result-status">Save all marks before publishing the result.</span>
      </div>
      ${questions.map((q, index) => {
        const max = Number(q.max_marks || 0);
        const manualRequired = needsManualMark(q);
        const pdfQuestion = /^PDF ANSWER SHEET QUESTION \d+$/i.test(String(q.question_text || ""));
        const options = arr(q.options);
        const optionHtml = options.length ? `<ul class="question-options">${options.map(o => `<li><strong>${esc(o.label || "")}</strong> — ${esc(o.text || "")}</li>`).join("")}</ul>` : "";
        return `<article class="answer-card" data-question="${esc(q.question_id)}" data-number="${esc(q.question_number || index + 1)}">
          <div class="answer-card-heading"><strong>Question ${esc(q.question_number || index + 1)}</strong><span>Maximum: ${max.toFixed(2)} marks</span></div>
          <p class="mark-question">${pdfQuestion ? "PDF answer-sheet item — inspect the student's attached answer and award the mark below." : esc(q.question_text || "")}</p>
          ${optionHtml}
          <div class="student-answer"><strong>Student's answer</strong><p>${esc(describeAnswer(q)).replace(/\n/g, "<br>")}</p></div>
          <div class="submitted-media" data-media-question="${esc(q.question_id)}" data-media-attempt="${esc(attempt.attempt_id)}"><strong>Student attachment(s)</strong><p class="muted">Checking for photos or voice recordings...</p></div>
          <label>${manualRequired ? `Marks awarded (0–${max})` : "Automatic marking"}</label>
          <input class="awarded-marks" type="number" min="0" max="${max}" step="0.01" value="${q.awarded_marks == null ? "" : Number(q.awarded_marks)}" placeholder="${manualRequired ? "Enter mark" : "Marked automatically"}" ${manualRequired ? "" : "disabled"}>
          <label>Feedback for student</label>
          <textarea class="teacher-feedback" rows="3" placeholder="Write feedback here...">${esc(q.teacher_feedback || "")}</textarea>
          <div class="mark-save-row"><button type="button" class="save-mark">Save this question</button><span class="mark-save-status">${!manualRequired ? "Scored using the answer key" : q.marked_at ? "Previously marked" : "Not marked yet"}</span></div>
        </article>`;
      }).join("")}`;

    answerPanel.querySelectorAll("[data-media-question]").forEach(loadMedia);
    updateTotals(attempt);

    answerPanel.querySelectorAll(".awarded-marks").forEach(input => input.addEventListener("input", () => updateTotals(attempt)));
    answerPanel.querySelectorAll(".save-mark").forEach(button => {
      const card = button.closest(".answer-card");
      const question = arr(attempt.questions).find(item => item.question_id === card.dataset.question);
      if (question && !needsManualMark(question)) {
        button.disabled = true;
        button.textContent = "Auto-marked";
        return;
      }
      button.addEventListener("click", async () => {
        if (saving) return;
        saving = true; button.disabled = true;
        try {
          await saveCard(card, attempt);
          say("Marks and feedback saved.", "success");
        } catch (error) { say(error.message || String(error), "error"); }
        finally { saving = false; button.disabled = false; }
      });
    });

    answerPanel.querySelector(".save-all-marks").addEventListener("click", async event => {
      if (saving) return;
      const button = event.currentTarget;
      const cards = [...answerPanel.querySelectorAll(".answer-card")];
      saving = true; button.disabled = true;
      try {
        for (const card of cards) {
          const q = arr(attempt.questions).find(item => item.question_id === card.dataset.question);
          if (q && !needsManualMark(q)) continue;
          if (card.querySelector(".awarded-marks").value.trim() === "" && q?.marked_at) continue;
          await saveCard(card, attempt);
        }
        say("All entered marks and feedback have been saved.", "success");
        answerPanel.querySelector(".confirm-result-status").textContent = "Marks saved. You can now confirm and publish the result.";
      } catch (error) { say(error.message || String(error), "error"); }
      finally { saving = false; button.disabled = false; }
    });

    answerPanel.querySelector(".confirm-result-btn").addEventListener("click", async event => {
      if (!confirm("Confirm this student's final result and make it visible in EXAM RESULTS?")) return;
      const button = event.currentTarget;
      const status = answerPanel.querySelector(".confirm-result-status");
      button.disabled = true; status.textContent = "Publishing result...";
      try {
        const result = await rpc("crest_online_teacher_confirm_result", { p_attempt_id: attempt.attempt_id });
        status.textContent = `Result published: ${Number(result.total_score || 0).toFixed(2)} / ${Number(result.total_marks || 0).toFixed(2)}.`;
        button.textContent = "Result published";
        say("The result has been confirmed and published to the student.", "success");
      } catch (error) {
        status.textContent = error.message || "Could not publish result.";
        button.disabled = false;
        say(error.message || String(error), "error");
      }
    });
  }

  async function loadSubmissions() {
    const examId = examSelect.value;
    if (!examId || loading) return;
    loading = true; loadBtn.disabled = true;
    submissionList.textContent = "Loading submitted students...";
    answerPanel.innerHTML = '<div class="empty-state">Loading student answers...</div>';
    say("Loading submitted examination papers...", "info");
    try {
      await ensureStaff();
      attempts = arr(await rpc("crest_online_teacher_submissions", { p_exam_id: examId }));
      activeAttemptId = attempts[0]?.attempt_id || null;
      renderSubmissionList();
      renderAnswers(activeAttempt());
      say(`${attempts.length} submitted examination(s) loaded.`, attempts.length ? "success" : "info");
      if (pageError) pageError.textContent = attempts.length
        ? "Select a student, inspect each answer, enter marks and save. Publish the result when marking is complete."
        : "No submitted attempts were found for this examination.";
      if (!attempts.length) answerPanel.innerHTML = '<div class="empty-state">No student has submitted this examination yet.</div>';
    } catch (error) {
      console.error("Load submissions:", error);
      submissionList.textContent = "Submissions could not be loaded.";
      answerPanel.innerHTML = '<div class="empty-state">Unable to load student answers. See the error message above.</div>';
      say(error.message || String(error), "error");
    } finally { loading = false; loadBtn.disabled = false; }
  }

  loadBtn.addEventListener("click", loadSubmissions);
  refreshBtn?.addEventListener("click", loadExams);
  examSelect.addEventListener("change", loadSubmissions);
  loadExams();
})();