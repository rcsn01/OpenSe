import type { RichTextEditorValue } from './RichTextEditor'

export type IssueRichTextPayload = {
  description_json: NonNullable<RichTextEditorValue['json']> | null
  description_html: string | null
  description_text: string | null
}

/**
 * One home for the rich-text payload the detail surface's save, comment submit,
 * and CreateIssueDialog all relied on by convention (plan §10). Null-tolerant so
 * the dialog's `?? null` sites are preserved exactly while the non-null draft
 * and comment values pass through unchanged.
 */
export const richTextToPayload = (value: RichTextEditorValue | null): IssueRichTextPayload => ({
  description_json: value?.json ?? null,
  description_html: value?.html ?? null,
  description_text: value?.text ?? null,
})