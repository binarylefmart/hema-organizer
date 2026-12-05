"use client";

import { useEffect, useRef } from "react";
import { marquerEvenementLu } from "@/actions/evenements";

/** Ouvrir la page d'une annonce la marque lue — par un appel (POST) après l'affichage, jamais au rendu. */
export function MarquerEvenementLu({ id, nonLu }: { id: string; nonLu: boolean }) {
  const fait = useRef(false);
  useEffect(() => {
    if (!nonLu || fait.current) return;
    fait.current = true;
    void marquerEvenementLu(id).catch(() => {});
  }, [id, nonLu]);
  return null;
}
