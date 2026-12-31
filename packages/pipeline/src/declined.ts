import { PermanentError } from "@vd/core";

/** An AI won't write this. Another one shouldn't be asked instead. */
export class Declined extends PermanentError {}
/** It went quiet for too long. */
export class Quiet extends Error {}
/**
 * Why an AI couldn't answer, to follow "because". `later` is true when it may work again by itself, and `busy` when
 * it's no use asking again for a few minutes.
 */
export type Problem = { why: string; later: boolean; busy?: boolean };
