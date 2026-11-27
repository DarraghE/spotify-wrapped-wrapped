export default function Disclaimer({ className = "" }: { className?: string }) {
  return (
    <p className={`text-xs leading-relaxed opacity-70 ${className}`}>
      <strong>Spotify Wrapped Wrapped is an independent, unofficial hackathon project.</strong> It is not affiliated with, endorsed
      by, or sponsored by Spotify AB. Spotify and Spotify Wrapped are trademarks of Spotify AB. No Spotify account data or playlist
      contents are read by this app or sent to any AI model: Spotify links are only shown through Spotify&apos;s official embed
      player. Musical &ldquo;Gift DNA&rdquo; is a playful aesthetic interpretation, not a statement about anyone&apos;s personality.
      Products, prices and images come from the retailers&apos; own pages at the time of discovery; always check the retailer before
      buying. We don&apos;t sell anything or earn commission.
    </p>
  );
}
