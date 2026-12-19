/** The body of the `## <version>` section, without the heading itself. */
export function notesFor(version: string, changelog: string): string;

/** The notes for a release: the changelog section, or a fallback line. */
export function releaseNotes(version: string, changelog: string): string;
