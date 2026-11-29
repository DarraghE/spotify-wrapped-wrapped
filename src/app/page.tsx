"use client";
import { useCallback, useState, useSyncExternalStore } from "react";
import Landing from "@/components/Landing";
import Results from "@/components/Results";

/**
 * One page, two states. The search lives in the URL (?q=…) so a results page
 * can be refreshed, shared, or left with the back button.
 */
const NAV = "wrapped:navigate";
const subscribe = (cb: () => void) => {
  window.addEventListener("popstate", cb);
  window.addEventListener(NAV, cb);
  return () => {
    window.removeEventListener("popstate", cb);
    window.removeEventListener(NAV, cb);
  };
};

function navigate(url: string) {
  window.history.pushState(null, "", url);
  window.dispatchEvent(new Event(NAV));
  window.scrollTo({ top: 0 });
}

export default function Home() {
  const search = useSyncExternalStore(subscribe, () => window.location.search, () => null);
  const [error, setError] = useState<string | null>(null);

  const go = useCallback((q: string) => {
    setError(null);
    navigate(`/?q=${encodeURIComponent(q)}`);
  }, []);

  const home = useCallback((message?: string) => {
    setError(message ?? null);
    navigate("/");
  }, []);

  if (search === null) return <div className="boot" />;
  const query = new URLSearchParams(search).get("q");
  if (query) return <Results key={query} query={query} onSearch={go} onHome={home} />;
  return <Landing onSearch={go} error={error} />;
}
