export default function Footer() {
  return (
    <footer id="origin">
      <div className="foot-row">
        <div className="foot-legal">
          <span>Firmware &amp; web code — MIT</span>
          <span className="foot-sep" aria-hidden="true">·</span>
          <span>Hardware, designs &amp; patterns — CC BY-SA 4.0</span>
          <span className="foot-break">Community patterns are licensed by their authors.</span>
        </div>
        <a href="/terms" className="foot-terms">Terms &amp; Privacy</a>
      </div>
      <div className="foot-meta">
        <span>
          <em className="wordmark">Patternflow</em> is a trademark of SeungHun Lee.
        </span>
        <span className="series">
          LED Synthesizer (2026) · Origin (2026)
        </span>
      </div>
    </footer>
  );
}
