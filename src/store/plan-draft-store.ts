import { create } from "zustand";

type PlanDraftStore = {
  title: string;
  plan: string;
  setTitle: (title: string) => void;
  setPlan: (plan: string) => void;
  clear: () => void;
};

/** What's typed on /new. Kept outside the form so it's still there after a trip to sign in. */
export const usePlanDraftStore = create<PlanDraftStore>()((set) => ({
  title: "",
  plan: "",
  setTitle: (title) => set({ title }),
  setPlan: (plan) => set({ plan }),
  clear: () => set({ title: "", plan: "" }),
}));
