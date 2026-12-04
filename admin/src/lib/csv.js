export function serializeCsv(rows) {
  if (!rows.length) throw new Error('There are no records to export.')
  const keys = Object.keys(rows[0])
  const escape = (value) => {
    const text = value == null ? '' : String(value)
    const dangerousPrefix = /^[\s\uFEFF]*[=+\-@]/u.test(text) || /^[\t\r\n]/.test(text)
    const safeText = typeof value === 'number' && Number.isFinite(value)
      ? text
      : dangerousPrefix ? `'${text}` : text
    return `"${safeText.replaceAll('"', '""')}"`
  }
  return [keys, ...rows.map((row) => keys.map((key) => row[key]))]
    .map((row) => row.map(escape).join(','))
    .join('\r\n')
}

export function downloadCsv(filename, rows) {
  const csv = serializeCsv(rows)
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  URL.revokeObjectURL(url)
}
