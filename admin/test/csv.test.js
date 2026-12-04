import assert from 'node:assert/strict'
import test from 'node:test'
import { serializeCsv } from '../src/lib/csv.js'

test('neutralizes spreadsheet formula prefixes, including leading whitespace', () => {
  const csv = serializeCsv([{
    direct: '=1+1',
    spaced: '  +SUM(A1:A2)',
    control: '\t@SUM(A1)',
    stringNegative: '-2+cmd()',
    number: -2,
    regular: 'Food',
  }])

  assert.equal(
    csv,
    '"direct","spaced","control","stringNegative","number","regular"\r\n' +
      '"\'=1+1","\'  +SUM(A1:A2)","\'\t@SUM(A1)","\'-2+cmd()","-2","Food"',
  )
})

test('escapes quotes and rejects empty exports', () => {
  assert.equal(serializeCsv([{ note: 'said "hello"' }]), '"note"\r\n"said ""hello"""')
  assert.throws(() => serializeCsv([]), /There are no records to export/)
})
