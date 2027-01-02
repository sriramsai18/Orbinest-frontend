/** The splash screen stays until the home page says that its first picture is on screen. */
let resolve;
export const firstFrame = new Promise((r) => { resolve = r; });
export const showFirstFrame = () => resolve();
