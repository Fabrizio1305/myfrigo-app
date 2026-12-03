// Navigation minimale de l'app embarquée : deux écrans (#/ et #/settings) sur
// l'ancre de l'URL, et une pile de « gestionnaires retour » pour le bouton
// retour Android : une feuille ouverte se ferme d'abord, puis on revient à
// l'écran précédent, et au premier écran l'app passe en arrière-plan.
import { useEffect, useState, useRef } from "react";

export function currentPath() {
  const h = typeof window !== "undefined" ? window.location.hash.replace(/^#/, "") : "";
  return h === "/settings" ? "/settings" : "/";
}

export function navigate(path) {
  if (currentPath() === path) return;
  window.location.hash = path;
}

export function useHashPath() {
  const [path, setPath] = useState(currentPath);
  useEffect(() => {
    const onChange = () => setPath(currentPath());
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  }, []);
  return path;
}

const handlers = [];

// Tant que `active` est vrai, le bouton retour appelle `onBack` (le plus
// récent d'abord) au lieu de quitter l'écran.
export function useBackHandler(active, onBack) {
  const ref = useRef(onBack);
  ref.current = onBack;
  useEffect(() => {
    if (!active) return undefined;
    const entry = () => ref.current();
    handlers.push(entry);
    return () => {
      const i = handlers.lastIndexOf(entry);
      if (i >= 0) handlers.splice(i, 1);
    };
  }, [active]);
}

// Renvoie true si le retour a été consommé par une feuille ou un écran.
export function handleBack() {
  const top = handlers.at(-1);
  if (top) {
    top();
    return true;
  }
  if (currentPath() !== "/") {
    window.history.length > 1 ? window.history.back() : navigate("/");
    return true;
  }
  return false;
}
