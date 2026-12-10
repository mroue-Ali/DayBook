/** The value of a select whose options are ids, where the empty option means "none". */
export const idOrNull = (value: string) => (value ? Number(value) : null)
