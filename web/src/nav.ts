import { useEffect, useState } from "react";

// Two kinds of page: the home page, and a receipt at /o/<order id>. Vercel
// serves index.html for every path, so this is all the routing the site needs.

export function go(path: string) {
  if (location.pathname === path) return;
  history.pushState(null, "", path);
  window.dispatchEvent(new PopStateEvent("popstate"));
  window.scrollTo(0, 0);
}

export function usePath() {
  const [path, setPath] = useState(location.pathname);
  useEffect(() => {
    const on = () => setPath(location.pathname);
    window.addEventListener("popstate", on);
    return () => window.removeEventListener("popstate", on);
  }, []);
  return path;
}

export const receiptPath = (id: string) => `/o/${id}`;
