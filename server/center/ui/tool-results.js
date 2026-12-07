"use strict";

window.CenterResults = (() => {
  const key = new URLSearchParams(location.search).get("task");
  const taskId = location.protocol !== "file:" && /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,99}$/.test(key || "") ? key : "";

  function newAttempt() {
    return {id: taskId ? crypto.randomUUID() : "", saved: false, busy: false};
  }

  function offer(parent, attempt, tool, text) {
    if (!taskId || !attempt) return;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "primary";
    const message = document.createElement("span");
    message.setAttribute("role", "status");
    function update() {
      button.disabled = attempt.saved || attempt.busy;
      button.textContent = attempt.saved ? "Результат в карточке" : "Сохранить результат в задачу";
    }
    update();
    button.addEventListener("click", async () => {
      if (attempt.busy || attempt.saved) return;
      attempt.busy = true;
      message.textContent = "";
      update();
      try {
        const response = await fetch("/api/center/tasks/" + encodeURIComponent(taskId) + "/results", {
          method: "POST", headers: {"Content-Type":"application/json"},
          body: JSON.stringify({id: attempt.id, tool, text})
        });
        if (!response.ok) {
          const detail = await response.json().catch(() => ({}));
          throw new Error(detail.error || "Не удалось сохранить результат.");
        }
        attempt.saved = true;
        if ("BroadcastChannel" in window) {
          const bus = new BroadcastChannel("work-center-results");
          bus.postMessage({task:taskId});
          bus.close();
        }
      } catch (error) {
        message.textContent = " " + (error instanceof TypeError ? "Сервер недоступен. Попробуй ещё раз." : error.message);
      } finally {
        attempt.busy = false;
        update();
      }
    });
    parent.append(button, message);
  }
  return {taskId, newAttempt, offer};
})();
