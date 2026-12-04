const DEFAULT_API = import.meta.env.DEV ? "" : "https://govguide-13b1.onrender.com";
const API_BASE = (import.meta.env.VITE_API_BASE || DEFAULT_API) + "/api/v1";

export async function fetchServices() {
  const res = await fetch(`${API_BASE}/services`);
  if (!res.ok) throw new Error(`Failed to load services: ${res.status}`);
  const json = await res.json();
  return json.data || json;
}

export async function fetchService(serviceCode) {
  const res = await fetch(`${API_BASE}/services/${serviceCode}`);
  if (!res.ok) throw new Error(`Failed to load service: ${res.status}`);
  const json = await res.json();
  return json.data || json;
}

export async function registerUser(username, password) {
  const res = await fetch(`${API_BASE}/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, password }),
  });
  if (!res.ok) {
    const text = await res.text();
    let message = res.status === 409 ? "Username already taken" : `Registration failed (${res.status}). Please try again.`;
    try {
      const json = JSON.parse(text);
      if (json.message) message = json.message;
    } catch {}
    throw new Error(message);
  }
  return res.json();
}

export async function verifyCredentials(username, password) {
  const header = "Basic " + btoa(username.toLowerCase() + ":" + password);
  const res = await fetch(`${API_BASE}/auth/verify`, {
    headers: { Authorization: header },
  });
  return res.ok ? header : null;
}

export async function fetchTask(taskId, authHeader) {
  const res = await fetch(`${API_BASE}/tasks/${taskId}`, {
    headers: { Authorization: authHeader },
  });
  if (!res.ok) return null;
  const json = await res.json();
  return json.data || json;
}

export function getSavedTaskIds() {
  try {
    return JSON.parse(localStorage.getItem("govguide-tasks") || "[]");
  } catch { return []; }
}

export function saveTaskId(taskId, serviceCode) {
  try {
    let tasks = getSavedTaskIds();
    const existing = tasks.findIndex(t => t.serviceCode === serviceCode);
    if (existing !== -1) {
      tasks[existing] = { taskId, serviceCode };
    } else {
      tasks.push({ taskId, serviceCode });
    }
    localStorage.setItem("govguide-tasks", JSON.stringify(tasks));
  } catch {}
}

export async function createTask(serviceCode, authHeader) {
  const res = await fetch(`${API_BASE}/tasks`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: authHeader,
    },
    body: JSON.stringify({
      serviceCode,
      context: { "workflow.selectedServiceRoute": serviceCode },
    }),
  });
  if (!res.ok) throw new Error(`Failed to create task: ${res.status}`);
  const json = await res.json();
  return json.data || json;
}

export async function fetchTaskApplication(taskId, authHeader) {
  const res = await fetch(`${API_BASE}/tasks/${taskId}/application`, {
    headers: { Authorization: authHeader },
  });
  if (!res.ok) throw new Error(`Failed to load application: ${res.status}`);
  const json = await res.json();
  return json.data || json;
}

export async function updateChecklistItem(taskId, requirementCode, state, authHeader) {
  const res = await fetch(`${API_BASE}/tasks/${taskId}/checklist-items/${requirementCode}`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      Authorization: authHeader,
    },
    body: JSON.stringify({ state }),
  });
  if (!res.ok) throw new Error(`Failed to update checklist: ${res.status}`);
  const json = await res.json();
  return json.data || json;
}

export async function createChildTask(parentTaskId, checklistItemId, dependencyCode, authHeader) {
  const body = { checklistItemId };
  if (dependencyCode) body.dependencyCode = dependencyCode;
  const res = await fetch(`${API_BASE}/tasks/${parentTaskId}/children`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: authHeader,
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    let msg = `Failed to create subtask: ${res.status}`;
    try {
      const errJson = await res.json();
      if (errJson.message) msg = errJson.message;
    } catch {}
    throw new Error(msg);
  }
  const json = await res.json();
  return json.data || json;
}

export async function submitFeedback(serviceCode, type, message, authHeader) {
  const res = await fetch(`${API_BASE}/feedback`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: authHeader },
    body: JSON.stringify({ serviceCode, type, message }),
  });
  if (!res.ok) throw new Error(`Failed to submit feedback: ${res.status}`);
  return res.json();
}

export async function submitReview(serviceCode, taskId, rating, message, authHeader) {
  const res = await fetch(`${API_BASE}/reviews`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: authHeader },
    body: JSON.stringify({ serviceCode, taskId, rating, message }),
  });
  if (!res.ok) throw new Error(`Failed to submit review: ${res.status}`);
  return res.json();
}

export async function checkReview(taskId, authHeader) {
  const res = await fetch(`${API_BASE}/reviews/check/${taskId}`, {
    headers: { Authorization: authHeader },
  });
  if (!res.ok) return { reviewed: false };
  const json = await res.json();
  return json.data || json;
}

export async function fetchAdminStats(authHeader) {
  const res = await fetch(`${API_BASE}/admin/stats`, {
    headers: { Authorization: authHeader },
  });
  if (!res.ok) throw new Error(`Failed to load stats: ${res.status}`);
  const json = await res.json();
  return json.data || json;
}

export async function fetchAdminUsers(authHeader) {
  const res = await fetch(`${API_BASE}/admin/users`, {
    headers: { Authorization: authHeader },
  });
  if (!res.ok) throw new Error(`Failed to load users: ${res.status}`);
  const json = await res.json();
  return json.data || json;
}

export async function fetchAdminFeedback(authHeader) {
  const res = await fetch(`${API_BASE}/admin/feedback`, {
    headers: { Authorization: authHeader },
  });
  if (!res.ok) throw new Error(`Failed to load feedback: ${res.status}`);
  const json = await res.json();
  return json.data || json;
}

export async function fetchAdminReviews(authHeader) {
  const res = await fetch(`${API_BASE}/admin/reviews`, {
    headers: { Authorization: authHeader },
  });
  if (!res.ok) throw new Error(`Failed to load reviews: ${res.status}`);
  const json = await res.json();
  return json.data || json;
}
