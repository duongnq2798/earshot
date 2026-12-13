/** An error whose message is safe and useful to show the person who caused it. */
export class UserError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'UserError';
  }
}

export const NOT_VISIBLE = 'Earshot shows nothing here: you cannot see this request.';
export const NOT_OPEN = 'This warning is no longer open. Refresh the panel.';

/** The error's name only: messages can carry request text, which logs must not. */
export const errorName = (error: unknown) => (error instanceof Error ? error.name : typeof error);
