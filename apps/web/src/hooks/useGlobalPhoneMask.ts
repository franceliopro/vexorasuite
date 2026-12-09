"use client";
import { useEffect } from "react";

/** Formata telefones brasileiros: +55 (99) 99999-9999 / (00) 99999-9999 */
export function applyPhoneMask(value: string): string {
  const digits = value.replace(/\D+/g, "");
  if (!digits) return "";
  let working = digits;
  if (working.startsWith("55") && digits.length > 10) working = working.slice(2);
  if (working.length === 11) return `+55 (${working.slice(0,2)}) ${working.slice(2,7)}-${working.slice(7)}`;
  if (working.length === 10) return `+55 (${working.slice(0,2)}) ${working.slice(2,6)}-${working.slice(6)}`;
  if (working.length > 11) return value;
  return working;
}

/** Máscara global de telefone para inputs type=tel e inputs com placeholder "55"/"(00)"/"99999". */
export function useGlobalPhoneMask() {
  useEffect(() => {
    function onInput(event: Event) {
      const target = event.target as HTMLInputElement | null;
      if (!target || target.tagName !== "INPUT") return;
      const hint = (target.placeholder || "") + (target.getAttribute("inputmode") || "");
      if (
        target.type !== "tel" &&
        !/55|\(00\)|9\d{4}/.test(hint)
      ) {
        return;
      }
      const next = applyPhoneMask(target.value);
      if (next !== target.value) {
        target.value = next;
        try {
          target.setSelectionRange(next.length, next.length);
        } catch {
          /* ignore */
        }
      }
    }
    document.addEventListener("input", onInput, true);
    return () => document.removeEventListener("input", onInput, true);
  }, []);
}
