import { describe, expect, it } from 'vitest'
import type { EditorDocument } from '../../../types'
import { richTextToPayload } from '../richTextPayload'

const doc: EditorDocument = { type: 'doc', content: [] }

describe('richTextToPayload', () => {
  it('maps a non-null editor value to the description payload fields exactly', () => {
    expect(richTextToPayload({ json: doc, html: '<p>Hello</p>', text: 'Hello' })).toEqual({
      description_json: doc,
      description_html: '<p>Hello</p>',
      description_text: 'Hello',
    })
  })

  it('maps a null value to all-null fields — the CreateIssueDialog contract', () => {
    expect(richTextToPayload(null)).toEqual({
      description_json: null,
      description_html: null,
      description_text: null,
    })
  })
})