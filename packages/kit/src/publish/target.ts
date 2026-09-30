/**
 * What a place to publish has to know how to do, for every tool that publishes.
 *
 * Three functions, deliberately. The seam is this small because it is currently
 * holding one target up: an interface designed around a second implementation
 * nobody has written is an interface designed around a guess, and the shape that
 * survives contact with `--s3` is not one that can be worked out in advance. So
 * this covers what every target provably needs — say whether it can run, put one
 * object somewhere, and hand back the address — and nothing speculative.
 *
 * The naming is *not* here. Where a page lands is the same on every target by
 * design, and a target that could answer it differently would be a target that
 * could break the one property worth having: that a link is a link wherever it
 * came from. The shared half of that is `naming.ts`; the key itself is each tool's.
 */
export type Target = {
  /** The flag that selects it, without dashes: `r2` for `--r2`. */
  flag: string

  /** One line, for the usage block. */
  blurb: string

  /**
   * Why this cannot run here, in a sentence a person can act on, or `null` when
   * it can. Checked *before* the export is built, so a missing login costs a
   * message rather than a minute of bundling first.
   */
  blocked: () => Promise<string | null>

  /**
   * Put `file` at `key`, and return the URL it can be read at.
   *
   * Returning the URL rather than deriving one is the whole contract: no
   * provider lets you compute the public address from the bucket name, and one
   * that is guessed at is a link that 404s after everything else succeeded.
   */
  send: (input: {
    file: string
    key: string
    bucket: string
    /**
     * The MIME type to serve it as.
     *
     * Said by the caller rather than sniffed from the extension, because a
     * bucket serves whatever it was told and there is no second chance: a page
     * sent as `application/octet-stream` downloads instead of opening,
     * and a PNG sent as `text/html` does the same. The command knows what it
     * built, so it is the one that says.
     */
    type: string
    /**
     * Somewhere to say what is taking so long.
     *
     * A target does not print — the kit's lint keeps `no-console` on outside its
     * command line precisely so that everything here hands its result back and lets
     * the command decide what is worth showing. But publishing can stall on
     * something only the target knows about, and silence for twenty seconds is
     * its own kind of failure, so this is the one thing it may report before it
     * is finished.
     */
    note: (text: string) => void
  }) => Promise<string>
}

/**
 * A target's own file declares it; `targets.ts` lists them. Registration by
 * side-effecting a shared array would make the set of targets depend on which
 * modules happened to be imported, which is a thing that goes wrong quietly.
 */
