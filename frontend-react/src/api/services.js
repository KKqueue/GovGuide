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

// One state's own place to apply, fees, office and time limit for a service. Null when that
// state has not been researched yet; throws when the server cannot be reached.
export async function fetchStateVersion(serviceCode, stateCode) {
  const res = await fetch(`${API_BASE}/services/${serviceCode}/states/${stateCode}`);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Failed to load state details: ${res.status}`);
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

// UTF-8 first: btoa alone throws on Hindi and other non-English letters in a password.
export function passwordHeader(username, password) {
  const bytes = new TextEncoder().encode(username.toLowerCase() + ":" + password);
  return "Basic " + btoa(String.fromCharCode(...bytes));
}

// Trades a password header for a session token, so the browser keeps the token, never the password.
// Returns null when the password is wrong.
export async function createSession(authorization) {
  const res = await fetch(`${API_BASE}/auth/session`, {
    method: "POST",
    headers: { Authorization: authorization },
  });
  if (res.status === 429) throw new Error("Too many attempts. Please wait a few minutes and try again.");
  if (res.status === 401) return null;
  if (!res.ok) throw new Error(`Sign-in failed (${res.status}). Please try again.`);
  const body = await res.json();
  return { header: `Bearer ${body.token}`, admin: body.admin === true };
}

// Ends this browser's session on the server. Best effort: signing out never waits for it.
export async function endSession(authHeader) {
  try {
    await fetch(`${API_BASE}/auth/session`, { method: "DELETE", headers: { Authorization: authHeader } });
  } catch {}
}

export async function fetchTask(taskId, authHeader) {
  const res = await fetch(`${API_BASE}/tasks/${taskId}`, {
    headers: { Authorization: authHeader },
  });
  if (!res.ok) return null;
  const json = await res.json();
  return json.data || json;
}

// The signed-in person's checklists, most complete first. Throws when the server cannot answer,
// so callers never mistake "could not read" for "has none".
export async function fetchMyTasks(authHeader, serviceCode) {
  const query = serviceCode ? `?serviceCode=${encodeURIComponent(serviceCode)}` : "";
  const res = await fetch(`${API_BASE}/tasks${query}`, {
    headers: { Authorization: authHeader },
  });
  if (!res.ok) throw new Error(`Failed to load checklists: ${res.status}`);
  const json = await res.json();
  return json.data || [];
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

// What the person told us about their case. A null answer means "not sure": items it would
// rule out stay on the checklist.
export async function updateTaskAnswers(taskId, answers, authHeader) {
  const res = await fetch(`${API_BASE}/tasks/${taskId}/answers`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Authorization: authHeader },
    body: JSON.stringify({ answers }),
  });
  if (!res.ok) throw new Error(`Failed to save answers: ${res.status}`);
  const json = await res.json();
  return json.data || json;
}

// The common documents the person has said they have (Aadhaar, PAN, photos, address proof).
export async function fetchWallet(authHeader) {
  const res = await fetch(`${API_BASE}/wallet`, { headers: { Authorization: authHeader } });
  if (!res.ok) throw new Error(`Failed to load wallet: ${res.status}`);
  const json = await res.json();
  return json.data || json;
}

// Replaces the list. The answer says how many checklist items this ticked.
export async function saveWallet(documents, authHeader) {
  const res = await fetch(`${API_BASE}/wallet`, {
    method: "PUT",
    headers: { "Content-Type": "application/json", Authorization: authHeader },
    body: JSON.stringify({ documents }),
  });
  if (!res.ok) throw new Error(`Failed to save wallet: ${res.status}`);
  const json = await res.json();
  return json.data || json;
}

// "About you": individual or agency, name, state, email. answered is false until first saved.
export async function fetchProfile(authHeader) {
  const res = await fetch(`${API_BASE}/profile`, { headers: { Authorization: authHeader } });
  if (!res.ok) throw new Error(`Failed to load profile: ${res.status}`);
  const json = await res.json();
  return json.data || json;
}

export async function saveProfile(profile, authHeader) {
  const res = await fetch(`${API_BASE}/profile`, {
    method: "PUT",
    headers: { "Content-Type": "application/json", Authorization: authHeader },
    body: JSON.stringify(profile),
  });
  if (!res.ok) throw new Error(`Failed to save profile: ${res.status}`);
  const json = await res.json();
  return json.data || json;
}

// Forgets the "About you" details; the account, checklists and wallet stay.
export async function deleteProfile(authHeader) {
  const res = await fetch(`${API_BASE}/profile`, { method: "DELETE", headers: { Authorization: authHeader } });
  if (!res.ok) throw new Error(`Failed to remove profile: ${res.status}`);
}

export async function fetchTaskApplication(taskId, authHeader) {
  const res = await fetch(`${API_BASE}/tasks/${taskId}/application`, {
    headers: { Authorization: authHeader },
  });
  if (!res.ok) throw new Error(`Failed to load application: ${res.status}`);
  const json = await res.json();
  return json.data || json;
}

// The application details a person noted down after applying on the official site.
async function sendApplication(method, path, body, authHeader) {
  const res = await fetch(`${API_BASE}${path}`, {
    method,
    headers: { "Content-Type": "application/json", Authorization: authHeader },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`Failed to save application: ${res.status}`);
  const json = await res.json();
  return json.data || json;
}

export function createApplication(taskId, fields, authHeader) {
  return sendApplication("POST", "/applications", { taskId, ...fields }, authHeader);
}

export function updateApplication(applicationId, fields, authHeader) {
  return sendApplication("PATCH", `/applications/${applicationId}`, fields, authHeader);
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
