import { create } from "zustand";
import { fetchSessionUser } from "@/lib/api-client";
import type { AuthUser } from "@/lib/auth-schema";

type SessionStore = {
  /** undefined while we don't know yet, null when signed out. */
  user: AuthUser | null | undefined;
  setUser: (user: AuthUser | null) => void;
  refresh: () => Promise<void>;
};

export const useSessionStore = create<SessionStore>()((set, get) => ({
  user: undefined,
  setUser: (user) => set({ user }),
  refresh: async () => {
    const before = get().user;
    const user = await fetchSessionUser();
    // A sign-in or sign-out that finished while we were asking is newer than this answer.
    if (get().user === before) set({ user });
  },
}));
