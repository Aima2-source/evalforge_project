"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  DEMO_SESSIONS,
  type LabDefinition,
  type RoleSession,
  type UserRole,
} from "@/lib/roles";

const SESSION_STORAGE_KEY = "evalforge_role_session_v1";
const CHALLENGES_STORAGE_KEY = "evalforge_teacher_challenges_v1";

interface SessionContextValue {
  session: RoleSession | null;
  hydrated: boolean;
  signIn: (role: UserRole, displayName: string, identifier: string) => void;
  quickDemoLogin: (role: UserRole) => void;
  switchRole: (role: UserRole) => void;
  signOut: () => void;
  teacherChallenges: LabDefinition[];
  addTeacherChallenge: (challenge: LabDefinition) => void;
  removeTeacherChallenge: (id: string) => void;
}

const SessionContext = createContext<SessionContextValue | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<RoleSession | null>(null);
  const [teacherChallenges, setTeacherChallenges] = useState<LabDefinition[]>([]);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    try {
      const rawSession = window.localStorage.getItem(SESSION_STORAGE_KEY);
      if (rawSession) {
        const parsed = JSON.parse(rawSession) as RoleSession;
        if (parsed && parsed.role && parsed.displayName) {
          setSession(parsed);
        }
      }
      const rawChallenges = window.localStorage.getItem(CHALLENGES_STORAGE_KEY);
      if (rawChallenges) {
        const parsedChallenges = JSON.parse(rawChallenges) as LabDefinition[];
        if (Array.isArray(parsedChallenges)) {
          setTeacherChallenges(parsedChallenges);
        }
      }
    } catch {
      // Ignore corrupt localStorage payloads cleanly.
    } finally {
      setHydrated(true);
    }
  }, []);

  const persistSession = useCallback((next: RoleSession | null) => {
    setSession(next);
    try {
      if (next) {
        window.localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(next));
      } else {
        window.localStorage.removeItem(SESSION_STORAGE_KEY);
      }
    } catch {
      // Ignore storage quota errors.
    }
  }, []);

  const signIn = useCallback(
    (role: UserRole, displayName: string, identifier: string) => {
      const demo = DEMO_SESSIONS[role];
      persistSession({
        role,
        displayName: displayName.trim() || demo.displayName,
        identifier: identifier.trim() || demo.identifier,
        signedInAt: new Date().toISOString(),
      });
    },
    [persistSession]
  );

  const quickDemoLogin = useCallback(
    (role: UserRole) => {
      const demo = DEMO_SESSIONS[role];
      persistSession({
        ...demo,
        signedInAt: new Date().toISOString(),
      });
    },
    [persistSession]
  );

  const switchRole = useCallback(
    (role: UserRole) => {
      if (!session) {
        quickDemoLogin(role);
        return;
      }
      persistSession({
        ...session,
        role,
      });
    },
    [session, quickDemoLogin, persistSession]
  );

  const signOut = useCallback(() => {
    persistSession(null);
  }, [persistSession]);

  const addTeacherChallenge = useCallback((challenge: LabDefinition) => {
    setTeacherChallenges((prev) => {
      const next = [challenge, ...prev.filter((c) => c.id !== challenge.id)];
      try {
        window.localStorage.setItem(CHALLENGES_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage errors.
      }
      return next;
    });
  }, []);

  const removeTeacherChallenge = useCallback((id: string) => {
    setTeacherChallenges((prev) => {
      const next = prev.filter((c) => c.id !== id);
      try {
        window.localStorage.setItem(CHALLENGES_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage errors.
      }
      return next;
    });
  }, []);

  const value = useMemo<SessionContextValue>(
    () => ({
      session,
      hydrated,
      signIn,
      quickDemoLogin,
      switchRole,
      signOut,
      teacherChallenges,
      addTeacherChallenge,
      removeTeacherChallenge,
    }),
    [
      session,
      hydrated,
      signIn,
      quickDemoLogin,
      switchRole,
      signOut,
      teacherChallenges,
      addTeacherChallenge,
      removeTeacherChallenge,
    ]
  );

  return (
    <SessionContext.Provider value={value}>{children}</SessionContext.Provider>
  );
}

export function useSession(): SessionContextValue {
  const ctx = useContext(SessionContext);
  if (!ctx) {
    throw new Error("useSession must be used inside SessionProvider.");
  }
  return ctx;
}
