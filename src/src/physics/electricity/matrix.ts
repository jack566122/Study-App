/** Real MNA and the equivalent two-real-block AC system use the same pivoted solve. */
export function solveMatrix(a: Float64Array[], rhs: Float64Array): Float64Array {
  const n = rhs.length;
  const scales = a.map(row => row.reduce((scale, value) => Math.max(scale, Math.abs(value)), 0));
  for (let col = 0; col < n; col++) {
    let pivot = col;
    let largest = 0;
    for (let row = col; row < n; row++) {
      const score = Math.abs(a[row][col]) / (scales[row] || 1);
      if (score > largest) { largest = score; pivot = row; }
    }
    if (!(largest > 4 * Number.EPSILON)) {
      throw new Error('方程无唯一解，请检查浮空节点、开路电流源或并联的理想电压支路');
    }
    if (pivot !== col) {
      [a[pivot], a[col]] = [a[col], a[pivot]];
      [rhs[pivot], rhs[col]] = [rhs[col], rhs[pivot]];
      [scales[pivot], scales[col]] = [scales[col], scales[pivot]];
    }
    for (let row = col + 1; row < n; row++) {
      if (a[row][col] === 0) continue;
      const factor = a[row][col] / a[col][col];
      for (let k = col + 1; k < n; k++) a[row][k] -= factor * a[col][k];
      rhs[row] -= factor * rhs[col];
    }
  }
  for (let row = n - 1; row >= 0; row--) {
    let value = rhs[row];
    for (let k = row + 1; k < n; k++) value -= a[row][k] * rhs[k];
    rhs[row] = value / a[row][row];
    if (!Number.isFinite(rhs[row])) throw new Error('数值超出范围，请检查元件参数');
  }
  return rhs;
}
