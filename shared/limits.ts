/** Höchstens so viele Buchseiten pro Durchgang (Upload, Handy-Kopplung, Analyse). */
export const MAX_PAGES = 16;
/** Ab mehr Seiten analysiert der Server in Paketen (je ein Vision-Aufruf) und führt die Ergebnisse zusammen. */
export const ANALYZE_BATCH = 5;
export const analyzeParts = (pages: number) => (pages > ANALYZE_BATCH + 1 ? Math.ceil(pages / ANALYZE_BATCH) : 1);
