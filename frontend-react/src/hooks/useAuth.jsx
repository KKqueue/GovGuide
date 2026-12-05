import { createContext, useContext, useState, useCallback } from "react";
import { verifyCredentials, registerUser } from "../api/services";

function obfuscate(str) {
  return btoa(str.split("").reverse().join(""));
}
function deobfuscate(str) {
  try { return atob(str).split("").reverse().join(""); } catch { return null; }
}

const defaultAuth = { user: null, authHeader: null, isAdmin: false, signIn: async () => {}, signUp: async () => {}, signOut: () => {} };
const AuthContext = createContext(defaultAuth);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    try { return localStorage.getItem("govguide-user"); } catch { return null; }
  });
  const [authHeader, setAuthHeader] = useState(() => {
    try {
      const stored = localStorage.getItem("govguide-auth");
      if (!stored) return null;
      return stored.startsWith("Basic ") ? stored : deobfuscate(stored);
    } catch { return null; }
  });

  // Display hint only: the server decides who may use the admin pages.
  const [isAdmin, setIsAdmin] = useState(() => {
    try { return localStorage.getItem("govguide-admin") === "1"; } catch { return false; }
  });

  const startSession = useCallback((username, { header, admin }) => {
    const normalised = username.toLowerCase();
    setUser(normalised);
    setAuthHeader(header);
    setIsAdmin(admin);
    try {
      localStorage.setItem("govguide-user", normalised);
      localStorage.setItem("govguide-auth", obfuscate(header));
      if (admin) localStorage.setItem("govguide-admin", "1"); else localStorage.removeItem("govguide-admin");
    } catch {}
    return header;
  }, []);

  const signIn = useCallback(async (username, password) => {
    const verified = await verifyCredentials(username, password);
    if (!verified) throw new Error("Invalid username or password.");
    return startSession(username, verified);
  }, [startSession]);

  const signUp = useCallback(async (username, password) => {
    await registerUser(username, password);
    const verified = await verifyCredentials(username, password);
    if (!verified) throw new Error("Registration succeeded but sign-in failed. Please try signing in.");
    return startSession(username, verified);
  }, [startSession]);

  const signOut = useCallback(() => {
    setUser(null);
    setAuthHeader(null);
    setIsAdmin(false);
    try {
      localStorage.removeItem("govguide-user");
      localStorage.removeItem("govguide-auth");
      localStorage.removeItem("govguide-admin");
      // Left by older versions, which kept a checklist list in the browser that was shared between accounts.
      localStorage.removeItem("govguide-tasks");
    } catch {}
  }, []);

  return (
    <AuthContext.Provider value={{ user, authHeader, isAdmin, signIn, signUp, signOut }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
