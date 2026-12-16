"use client";

import { useSyncExternalStore } from "react";

const STORAGE_KEY = "finanzas_privacy";
const DIGITS_STORAGE_KEY = "finanzas_privacy_digits";
const CHANGE_EVENT = "finanzas-privacy-change";
export const MIN_PRIVACY_DIGITS = 2;
export const MAX_PRIVACY_DIGITS = 5;

function clampDigits(val: number): number {
  if (!Number.isFinite(val)) return MIN_PRIVACY_DIGITS;
  return Math.min(MAX_PRIVACY_DIGITS, Math.max(MIN_PRIVACY_DIGITS, Math.floor(val)));
}

function readPrivacyMode(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return localStorage.getItem(STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

function readPrivacyDigits(): number {
  if (typeof window === "undefined") return MIN_PRIVACY_DIGITS;
  try {
    const raw = localStorage.getItem(DIGITS_STORAGE_KEY);
    if (!raw) return MIN_PRIVACY_DIGITS;
    return clampDigits(Number(raw));
  } catch {
    return MIN_PRIVACY_DIGITS;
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

export function setPrivacyDigits(digits: number) {
  const clamped = clampDigits(digits);
  try {
    localStorage.setItem(DIGITS_STORAGE_KEY, String(clamped));
  } catch {
    // Ignore storage errors
  }
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(CHANGE_EVENT));
  }
}

export function usePrivacyMode(): boolean {
  return useSyncExternalStore(subscribe, readPrivacyMode, () => false);
}

export function usePrivacyDigits(): number {
  return useSyncExternalStore(subscribe, readPrivacyDigits, () => MIN_PRIVACY_DIGITS);
}
