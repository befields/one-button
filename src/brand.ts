// Two editions from one codebase: the Red Hat edition (onebutton.html) shows the official logo;
// the general edition (onebutton-open.html, `vite build --mode open`) shows none.
export const OPEN_EDITION = import.meta.env?.MODE === 'open';
