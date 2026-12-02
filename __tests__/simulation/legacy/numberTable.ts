export function numberTable(rows: number, columns: number) {
  const values = new Float64Array(rows * columns);
  return {
    get: (row: number, column: number): number => values[row * columns + column] ?? 0,
    set: (row: number, column: number, value: number): void => {
      values[row * columns + column] = value;
    },
    fillRows: (count: number, value: number): void => {
      values.fill(value, 0, count * columns);
    },
  };
}

export type NumberTable = ReturnType<typeof numberTable>;
