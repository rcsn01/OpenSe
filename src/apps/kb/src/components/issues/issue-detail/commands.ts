import { toast } from 'sonner'

/**
 * The one try/catch/toast body for every guarded command on the Issue detail
 * surface (plan §3.3). Runs the mutation, toasts success when a message is
 * given (reaction toggles deliberately pass none), maps the error the way the
 * hand-rolled handlers always did, and returns success as a boolean so callers
 * reset selection state only on success — today's semantics, where resets sit
 * inside the try after `mutateAsync`.
 */
export async function runIssueCommand(
  task: Promise<unknown>,
  messages: { success?: string; error: string },
): Promise<boolean> {
  try {
    await task
    if (messages.success) toast.success(messages.success)
    return true
  } catch (error) {
    toast.error(error instanceof Error ? error.message : messages.error)
    return false
  }
}