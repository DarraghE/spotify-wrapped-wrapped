"use client";
import { useRef, useState } from "react";
import { Chrome, PixelStars, PixelZig, RainbowRibbon } from "./Art";
import { detectInput } from "@/lib/client";
import { EXAMPLES } from "@/lib/examples";

const KIND: Record<string, string> = { playlist: "Playlist", album: "Album", artist: "Artist", track: "Song", link: "Link" };

const splitArtists = (s: string) =>
  s
    .split(/,|\n|;/)
    .map((a) => a.trim())
    .filter(Boolean);

/** Full-screen, non-scrolling landing. Art stays on the edges; the centre is logo, headline, link input. */
export default function Landing({ onSearch, error }: { onSearch: (q: string) => void; error: string | null }) {
  const [mode, setMode] = useState<"link" | "artists">("link");
  const [value, setValue] = useState("");
  const [tried, setTried] = useState(false);
  const [serverError, setServerError] = useState(error);
  const input = useRef<HTMLInputElement>(null);

  const d = detectInput(value);
  const artists = mode === "artists" && d.kind === "text" ? splitArtists(value) : [];
  const bad = d.kind === "badlink" || (tried && d.kind === "empty");

  const switchTo = (m: "link" | "artists") => {
    setMode(m);
    setValue("");
    setTried(false);
    setServerError(null);
    requestAnimationFrame(() => input.current?.focus());
  };

  const submit = (raw = value) => {
    setTried(true);
    const k = detectInput(raw).kind;
    if (k === "spotify" || k === "text") onSearch(raw.trim());
    else input.current?.focus();
  };

  const examples = (
    <span className="hero-examples">
      {EXAMPLES.map((e) => (
        <button key={e.url} type="button" onClick={() => onSearch(e.url)}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={e.cover} alt="" width={20} height={20} />
          {e.name}
        </button>
      ))}
    </span>
  );

  let status: React.ReactNode;
  if (serverError && !value) {
    status = <span className="hero-err">{serverError}</span>;
  } else if (d.kind === "spotify") {
    status = <span className="hero-ok">✦ {KIND[d.label ?? "link"]} found. Ready to unwrap.</span>;
  } else if (d.kind === "badlink") {
    status = <span className="hero-err">That doesn&rsquo;t look like a Spotify link. In Spotify: Share → Copy link.</span>;
  } else if (mode === "artists") {
    status = (
      <span className="hero-try">
        {artists.length ? (
          <span className="hero-ok">✦ Unwrapping gifts for fans of {artists.slice(0, 4).join(" · ")}{artists.length > 4 ? ` +${artists.length - 4}` : ""}</span>
        ) : tried ? (
          <span className="hero-err">Type at least one artist they love.</span>
        ) : (
          <span>Separate artists with commas.</span>
        )}
        {!artists.length && (
          <span className="hero-pop">
            <span className="hero-or">or try one of these playlists</span>
            {examples}
          </span>
        )}
        <button type="button" className="hero-switch" onClick={() => switchTo("link")}>
          Got a link after all? Paste it instead
        </button>
      </span>
    );
  } else if (d.kind === "text") {
    status = <span className="hero-ok">✦ We&rsquo;ll unwrap gifts for fans of {value.trim().slice(0, 40)}{value.trim().length > 40 ? "…" : ""}</span>;
  } else {
    status = (
      <span className="hero-try">
        {tried && <span className="hero-err">Paste a playlist link first.</span>}
        <button type="button" className="hero-switch" onClick={() => switchTo("artists")}>
          No link? Type their artists instead
        </button>
      </span>
    );
  }

  return (
    <main className="hero grain">
      {/* edge art */}
      <div className="hero-side hero-arcs" aria-hidden />
      <div className="hero-side hero-sq-blue" aria-hidden />
      <PixelZig className="hero-side hero-zig" />
      <RainbowRibbon className="hero-side hero-ribbon" />
      <Chrome className="hero-side hero-chrome" />
      <PixelStars className="hero-side hero-stars" />

      {/* centre */}
      <div className="hero-art" role="img" aria-label="Spotify Wrapped Wrapped">
        <div className="hero-logo" />
        <div className="hero-block" />
      </div>

      <h1 className="hero-title">
        Turn their playlist into the <em>perfect gift.</em>
      </h1>

      <form
        className="hero-form"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <label className={`pill-field pill-field--big${bad ? " is-bad" : ""}`}>
          <span className="sr-only">{mode === "artists" ? "Artists they love, separated by commas" : "Spotify playlist link"}</span>
          <input
            ref={input}
            value={value}
            onChange={(e) => {
              setValue(e.target.value);
              setServerError(null);
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape" && mode === "artists") switchTo("link");
            }}
            onPaste={(e) => {
              const text = e.clipboardData.getData("text").trim();
              if (detectInput(text).kind === "spotify") {
                e.preventDefault();
                setValue(text);
                submit(text);
              }
            }}
            inputMode={mode === "artists" ? "text" : "url"}
            autoComplete="off"
            autoCapitalize={mode === "artists" ? "words" : "off"}
            spellCheck={false}
            placeholder={mode === "artists" ? "e.g. Mitski, Bon Iver, Charli xcx" : "Paste a playlist link"}
            autoFocus
          />
          <button type="submit" className="pill-go">
            Unwrap<span className="hide-sm"> gifts</span> &rarr;
          </button>
        </label>
        <div className="hero-status" aria-live="polite">
          {status}
        </div>
      </form>
    </main>
  );
}
