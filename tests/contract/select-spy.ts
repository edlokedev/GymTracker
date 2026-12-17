// Records the column list of every `.select(cols)` and every `.insert(row)` a
// query module sends through a stub client. The stub returns full fixture
// rows regardless of the columns asked for, so a missing column in a real
// select would otherwise go unnoticed.
export interface SelectSpy {
  selects: Array<{ table: string; cols: string }>
  inserts: Array<{ table: string; row: unknown }>
  columnsFor(table: string): string[]
}

// biome-ignore lint/suspicious/noExplicitAny: stub client shape
export function spyOnQueries(db: any): SelectSpy {
  const spy: SelectSpy = {
    selects: [],
    inserts: [],
    columnsFor(table) {
      return spy.selects
        .filter((s) => s.table === table)
        .flatMap((s) => s.cols.split(',').map((c) => c.trim()))
    },
  }
  const from = db.from.bind(db)
  db.from = (table: string) => {
    const builder = from(table)
    const select = builder.select.bind(builder)
    builder.select = (cols?: string, opts?: unknown) => {
      spy.selects.push({ table, cols: cols ?? '*' })
      return select(cols, opts)
    }
    const insert = builder.insert.bind(builder)
    builder.insert = (row: unknown) => {
      spy.inserts.push({ table, row })
      return insert(row)
    }
    return builder
  }
  return spy
}
