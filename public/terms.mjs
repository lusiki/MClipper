// Used on both sides of the HTTP boundary. Quotes and query-language operators
// cannot be smuggled into the vendor expression.
export function cleanTerms(input) {
  if (!Array.isArray(input) || !input.length) throw Error('empty')
  const seen = new Set()
  const terms = []
  for (const raw of input) {
    if (typeof raw !== 'string') throw Error('invalid')
    const term = raw.normalize('NFC').trim().replace(/\s+/gu, ' ')
    if (!term || term.length > 100 || term.split(' ').length > 2) throw Error('length')
    if (!term.split(' ').every(word => /[\p{L}\p{N}]/u.test(word) &&
        /^[\p{L}\p{M}\p{N}.'’#@&+%_-]+$/u.test(word))) throw Error('invalid')
    const key = term.toLocaleLowerCase('hr')
    if (!seen.has(key)) terms.push(term)
    seen.add(key)
  }
  if (terms.length > 10) throw Error('limit')
  return terms
}
