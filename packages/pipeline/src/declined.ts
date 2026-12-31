import { PermanentError } from "@vd/core";

/** An AI won't write this. Another one shouldn't be asked instead. */
export class Declined extends PermanentError {}
/** Why an AI couldn't answer, to follow "because". `later` is true when it may work again by itself. */
export type Problem = { why: string; later: boolean };
