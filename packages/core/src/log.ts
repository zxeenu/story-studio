/** Lines for the terminal the studio runs in. What people wrote in a chat, and who they are, stay out of them. */
const now = () => new Date().toTimeString().slice(0, 8);
export const say = (line: string) => console.log(`${now()} ${line}`);
/** Something went wrong, or is taking long, but the studio carries on. */
export const warn = (line: string) => console.warn(`${now()} WARNING: ${line}`);
