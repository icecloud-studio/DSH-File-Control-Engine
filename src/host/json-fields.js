/**
 * Lightweight top-level JSON string-field extraction for durable tool
 * arguments. A `write` call can carry a multi-megabyte `content`, and
 * `JSON.parse` would materialise it just to read `file_path`; this scanner
 * skips values it does not need and decodes only the requested strings.
 */

/** Locate the closing quote of a JSON string whose content starts at `from`. */
function stringEnd(raw, from) {
  let search = from
  while (search <= raw.length) {
    const quote = raw.indexOf('"', search)
    if (quote < 0) throw new SyntaxError('unterminated string')
    let slashes = 0
    for (let index = quote - 1; index >= from && raw[index] === '\\'; index -= 1) slashes += 1
    if (slashes % 2 === 0) return quote
    search = quote + 1
  }
  throw new SyntaxError('unterminated string')
}

/** Read and decode one JSON string starting at `state.at` (the opening quote). */
function readString(raw, state) {
  const start = state.at
  const end = stringEnd(raw, start + 1)
  state.at = end + 1
  return JSON.parse(raw.slice(start, end + 1))
}

/** Skip one JSON string without copying or decoding it. */
function skipString(raw, state) {
  if (raw.charCodeAt(state.at) !== 34) throw new SyntaxError('string expected')
  state.at = stringEnd(raw, state.at + 1) + 1
}

/** Skip one JSON value of any shape. */
function skipValue(raw, state) {
  skipWhitespace(raw, state)
  const code = raw.charCodeAt(state.at)
  if (code === 34) {
    skipString(raw, state)
    return
  }
  if (code === 123) {
    state.at += 1
    skipWhitespace(raw, state)
    if (raw[state.at] === '}') {
      state.at += 1
      return
    }
    while (state.at < raw.length) {
      skipWhitespace(raw, state)
      skipString(raw, state)
      skipWhitespace(raw, state)
      if (raw[state.at] !== ':') throw new SyntaxError('colon expected')
      state.at += 1
      skipValue(raw, state)
      skipWhitespace(raw, state)
      const next = raw[state.at]
      if (next === ',') {
        state.at += 1
        continue
      }
      if (next === '}') {
        state.at += 1
        return
      }
      throw new SyntaxError('object separator expected')
    }
    throw new SyntaxError('unterminated object')
  }
  if (code === 91) {    state.at += 1
    skipWhitespace(raw, state)
    if (raw[state.at] === ']') {
      state.at += 1
      return
    }
    while (state.at < raw.length) {
      skipValue(raw, state)
      skipWhitespace(raw, state)
      const next = raw[state.at]
      if (next === ',') {
        state.at += 1
        continue
      }
      if (next === ']') {
        state.at += 1
        return
      }
      throw new SyntaxError('array separator expected')
    }
    throw new SyntaxError('unterminated array')
  }
  // Number, true, false, null.
  while (state.at < raw.length && !',}] \t\r\n'.includes(raw[state.at])) state.at += 1
}

/** Skip whitespace at the current position. */
function skipWhitespace(raw, state) {
  while (state.at < raw.length && ' \t\r\n'.includes(raw[state.at])) state.at += 1
}

/**
 * Extract the requested top-level string fields from a JSON object.
 * Returns `undefined` when the input is not a valid JSON object (the caller
 * can fall back to `JSON.parse` for error reporting).
 * @param raw - raw JSON text.
 * @param fields - field names to decode.
 * @returns an object holding only the string fields that were present.
 */
export function extractStringFields(raw, fields) {
  if (typeof raw !== 'string') return undefined
  const wanted = new Set(fields)
  const out = {}
  const state = { at: 0 }
  try {
    skipWhitespace(raw, state)
    if (raw[state.at] !== '{') return undefined
    state.at += 1
    skipWhitespace(raw, state)
    if (raw[state.at] === '}') return out
    while (state.at < raw.length) {
      skipWhitespace(raw, state)
      const key = readString(raw, state)
      skipWhitespace(raw, state)
      if (raw[state.at] !== ':') return undefined
      state.at += 1
      skipWhitespace(raw, state)
      if (wanted.has(key) && raw[state.at] === '"') {
        out[key] = readString(raw, state)
      } else {
        skipValue(raw, state)
      }
      skipWhitespace(raw, state)
      const next = raw[state.at]
      if (next === ',') {
        state.at += 1
        continue
      }
      if (next === '}') return out
      return undefined
    }
    return undefined
  } catch {
    return undefined
  }
}
