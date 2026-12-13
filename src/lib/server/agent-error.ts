/**
 * An error whose message is safe to show to users.
 * `cause` holds the technical detail for server logs only.
 */
export class AgentError extends Error {
  readonly retryable: boolean;

  constructor(userMessage: string, retryable: boolean, options?: { cause?: string }) {
    super(userMessage, options);
    this.name = "AgentError";
    this.retryable = retryable;
  }
}
