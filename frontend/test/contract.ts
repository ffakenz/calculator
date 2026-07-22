// docs/api-spec.yml is the source of truth for both sides (ADR 7). The frontend's
// properties read their oracle from it here, at test runtime, so that editing the
// contract without editing the code fails the build — the same standing the backend's
// contract tests have (ADR 9). Reading it as text rather than through a YAML parser
// keeps the approved dependency set closed; every lookup fails loudly instead of
// quietly finding nothing.
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const CONTRACT = resolve(process.cwd(), '../docs/api-spec.yml')

const contract = readFileSync(CONTRACT, 'utf8')

const schemaBlock = (schema: string): string => {
  const opening = `\n    ${schema}:\n`
  const start = contract.indexOf(opening)
  if (start < 0) throw new Error(`the contract declares no schema ${schema}`)
  const body = contract.slice(start + opening.length)
  const next = body.search(/\n {0,4}\S/)
  return next < 0 ? body : body.slice(0, next)
}

export const patternOf = (schema: string): RegExp => {
  const found = /^ {6}pattern: '(.+)'$/m.exec(schemaBlock(schema))
  const pattern = found?.[1]
  if (pattern === undefined) throw new Error(`${schema} declares no pattern`)
  return new RegExp(pattern)
}

export const enumOf = (schema: string): readonly string[] => {
  const found = /^ {6}enum: \[(.+)\]$/m.exec(schemaBlock(schema))
  const members = found?.[1]
  if (members === undefined) throw new Error(`${schema} declares no enum`)
  return members.split(',').map((member) => member.trim())
}
