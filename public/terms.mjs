// Shared by the browser and the API. Keep ambiguous short names such as
// AI, IT, US and SAD searchable in either case.
const fillerWords = new Set([
  'ako','ali','bez','bi','će','da','do','ga','ili','iz','je','jer','kao','koja','koje','koji',
  'li','na','ne','ni','nije','nisu','od','pa','po','sa','se','su','što','te','to','uz','za',
  'an','and','are','as','at','be','but','by','for','from','has','have','if','in','is',
  'not','of','on','or','that','the','this','was','were','with'
])

function isGeneric(term) {
  // Inspect letter and number runs, ignoring punctuation and combining marks.
  // A single meaningful word or a number keeps the entire phrase intact.
  const plain = term.normalize('NFKC').toLocaleLowerCase('hr').replace(/\p{M}/gu, '')
  const words = plain.match(/[\p{L}\p{N}]+/gu) ?? []
  return words.every(word => /^\p{L}$/u.test(word) || fillerWords.has(word))
}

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
    if (isGeneric(term)) throw Error('generic')
    const key = term.toLocaleLowerCase('hr')
    if (!seen.has(key)) terms.push(term)
    seen.add(key)
  }
  if (terms.length > 10) throw Error('limit')
  return terms
}
