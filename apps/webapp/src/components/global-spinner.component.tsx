function GlobalSpinner() {
  return (
    <section id="loader" className="loader" role="status" aria-label="Loading">
      {/* issue 325: big wordmark initial at the center of the loading circle.
          Pre-rendered PNG of the Lobster Two "M" (public/loader-mark.png)
          instead of live text: no webfont load, so no font-swap flicker on
          hard reload, and no baked-in background like the old logo image */}
      <img className="loader-mark" src="/loader-mark.png" alt="" aria-hidden="true" />
    </section>
  );
}

export default GlobalSpinner;
