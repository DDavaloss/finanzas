"use client";

import { useSyncExternalStore } from "react";

const STORAGE_KEY = "finanzas_privacy";
const CHANGE_EVENT = "finanzas-privacy-change";

function readPrivacyMode(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return localStorage.getItem(STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

function subscribe(onStoreChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = () => onStoreChange();
  window.addEventListener(CHANGE_EVENT, handler);
  window.addEventListener("storage", handler);
  return () => {
    window.removeEventListener(CHANGE_EVENT, handler);
    window.removeEventListener("storage", handler);
  };
}

export function setPrivacyMode(hidden: boolean) {
  try {
    localStorage.setItem(STORAGE_KEY, hidden ? "1" : "0");
  } catch {
    // Ignore storage errors
  }
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(CHANGE_EVENT));
  }
}

export function togglePrivacyMode() {
  setPrivacyMode(!readPrivacyMode());
}

export function usePrivacyMode(): boolean {
  return useSyncExternalStore(subscribe, readPrivacyMode, () => false);
}
